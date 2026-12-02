"""Private server-side credentials, separate from resources, snapshots and downloads."""

import json
import os
import threading
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

from .editorial_models import ModelCatalogInput, ModelConnectionInput, ModelConnectionState
from .model_catalog import list_models, reasoning_options
from .model_provider import PROVIDERS, ProviderPlanner


class ModelConnections:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.RLock()
        self.version = 0
        self.providers = {}
        self.active = None
        self.error = None

    def load(self):
        if not self.path.exists():
            return
        try:
            with self.path.open("rb") as stream:
                raw = stream.read(16385)
            if len(raw) > 16384:
                raise ValueError
            data = json.loads(raw)
            providers = {}
            for provider, entry in data["providers"].items():
                body = ModelConnectionInput(
                    provider=provider,
                    model=entry["model"],
                    api_key=entry["api_key"],
                    reasoning_effort=entry.get("reasoning_effort", "auto"),
                    expected_version=0,
                )
                self.validate_key(body.api_key)
                providers[provider] = {
                    "model": body.model,
                    "key": body.api_key,
                    "reasoning_effort": body.reasoning_effort,
                }
            active = data["active"]
            version = data["version"]
            if active not in {None, *providers} or not isinstance(version, int) or version < 0:
                raise ValueError
            self.providers, self.active, self.version = providers, active, version
        except (
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            OSError,
            RecursionError,
            HTTPException,
        ):
            self.error = "저장된 모델 연결을 읽지 못했습니다. API 키를 다시 등록해주세요."

    @staticmethod
    def validate_key(key):
        value = key.get_secret_value() if key is not None else ""
        if not 8 <= len(value) <= 4096 or any(not 33 <= ord(c) <= 126 for c in value):
            raise HTTPException(422, "API 키는 공백 없는 유효한 키를 입력해주세요.")

    def state(self):
        with self.lock:
            entry = self.providers.get(self.active)
            return ModelConnectionState(
                version=self.version,
                configured=entry is not None,
                provider=self.active,
                model=entry["model"] if entry else None,
                reasoning_effort=entry.get("reasoning_effort", "auto") if entry else "auto",
                error=self.error,
                providers=[
                    {
                        "id": key,
                        "name": value["name"],
                        "default_model": value["default_model"],
                        "model": self.providers.get(key, {}).get("model", value["default_model"]),
                        "has_key": key in self.providers,
                        "reasoning_effort": self.providers.get(key, {}).get(
                            "reasoning_effort", "auto"
                        ),
                        "reasoning_options": reasoning_options(
                            key, self.providers.get(key, {}).get("model", value["default_model"])
                        ),
                    }
                    for key, value in PROVIDERS.items()
                ],
            )

    def planner(self):
        with self.lock:
            entry = self.providers.get(self.active)
            return (
                ProviderPlanner(
                    self.active, entry["model"], entry["key"], entry.get("reasoning_effort", "auto")
                )
                if entry
                else None
            )

    def write(self, providers, active):
        data = {
            "version": self.version + 1,
            "active": active,
            "providers": {
                provider: {
                    "model": entry["model"],
                    "api_key": entry["key"].get_secret_value(),
                    "reasoning_effort": entry.get("reasoning_effort", "auto"),
                }
                for provider, entry in providers.items()
            },
        }
        temporary = self.path.with_name(self.path.name + "." + uuid4().hex + ".tmp")
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
                json.dump(data, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        except OSError as error:
            raise HTTPException(503, "모델 연결을 서버에 저장하지 못했습니다.") from error
        finally:
            temporary.unlink(missing_ok=True)
        self.providers, self.active = providers, active
        self.version += 1
        self.error = None

    def catalog(self, body: ModelCatalogInput):
        return list_models(body.provider, self.key_for(body))

    def key_for(self, body: ModelCatalogInput):
        with self.lock:
            if self.version != body.expected_version:
                raise HTTPException(409, "모델 연결 설정이 변경됐습니다. 다시 열어 확인해주세요.")
            saved = self.providers.get(body.provider, {})
            key = body.api_key if body.api_key is not None else saved.get("key")
            self.validate_key(key)
            return key

    def configure(self, body: ModelConnectionInput):
        key = self.key_for(body)
        candidate = ProviderPlanner(body.provider, body.model, key, body.reasoning_effort)
        candidate.check()
        with self.lock:
            if self.version != body.expected_version:
                raise HTTPException(409, "확인 중 모델 설정이 변경됐습니다. 다시 저장해주세요.")
            self.write(
                {
                    **self.providers,
                    body.provider: {
                        "model": body.model,
                        "key": key,
                        "reasoning_effort": body.reasoning_effort,
                    },
                },
                body.provider,
            )
            return candidate

    def remove(self, provider, expected_version):
        with self.lock:
            if self.version != expected_version:
                raise HTTPException(409, "모델 연결 설정이 변경됐습니다. 다시 열어 확인해주세요.")
            self.write(
                {key: value for key, value in self.providers.items() if key != provider},
                None if self.active == provider else self.active,
            )
            return self.planner()
