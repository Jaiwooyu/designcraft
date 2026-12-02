"""Account model discovery and provider-specific reasoning controls.

Capability references:
https://developers.openai.com/api/docs/guides/reasoning
https://platform.claude.com/docs/en/api/models/list
https://platform.claude.com/docs/en/build-with-claude/effort
"""

import re
from urllib.parse import urlencode

from .editorial_models import ModelCatalog, ModelOption

EFFORTS = ("none", "minimal", "low", "medium", "high", "xhigh", "max")


def reasoning_options(provider, model, metadata=None):
    if provider == "anthropic":
        capabilities = (metadata or {}).get("capabilities")
        if isinstance(capabilities, dict) and isinstance(capabilities.get("effort"), dict):
            effort = capabilities["effort"]
            return ["auto"] + [
                level
                for level in EFFORTS
                if isinstance(effort.get(level), dict) and effort[level].get("supported") is True
            ]
        if re.match(r"^claude-(?:opus|sonnet|haiku|fable|mythos)-5(?:-|$)", model):
            return ["auto", "low", "medium", "high", "xhigh", "max"]
        if re.match(r"^claude-opus-4-[78](?:-|$)", model):
            return ["auto", "low", "medium", "high", "xhigh", "max"]
        if re.match(r"^claude-opus-4-6(?:-|$)", model):
            return ["auto", "low", "medium", "high", "max"]
        if re.match(r"^claude-(?:opus-4-5|sonnet-4-6)(?:-|$)", model):
            return ["auto", "low", "medium", "high"]
    else:
        # /v1/models has no reasoning capabilities. Unknown families retain provider defaults.
        if re.match(r"^gpt-6(?:\.[12])?(?:-|$)", model):
            return ["auto", "low", "medium", "high", "xhigh", "max"]
        if re.match(r"^gpt-5\.6(?:-|$)", model):
            return ["auto", "none", "low", "medium", "high", "xhigh", "max"]
        if re.match(r"^gpt-5\.[245](?:-|$)", model):
            return ["auto", "none", "low", "medium", "high", "xhigh"]
        if re.match(r"^gpt-5\.1(?:-|$)", model):
            return ["auto", "none", "low", "medium", "high"]
        if re.match(r"^gpt-5(?:-|$)", model):
            return ["auto", "minimal", "low", "medium", "high"]
        if re.match(r"^(?:o3|o4-mini)(?:-|$)", model):
            return ["auto", "low", "medium", "high"]
    return ["auto"]


def model_name(model):
    name = re.sub(r"-(\d{4})-?(\d{2})-?(\d{2})$", r" (\1-\2-\3)", model)
    family, _, snapshot = name.partition(" (")
    if family.startswith("claude-"):
        family = re.sub(r"-(\d+)-(\d+)$", r"-\1.\2", family)
        family = family.replace("-", " ").title()
    elif family.startswith("gpt-"):
        family = "GPT-" + family[4:].replace("-", " ").title()
    else:
        family = family.replace("-", " ")
    return family + (" (" + snapshot if snapshot else "")


def list_models(provider, key):
    # Lazy import avoids a cycle with the planner using the reasoning helpers below.
    from .model_provider import ProviderError, request_json

    models = {}
    cursor = None
    for _ in range(4):
        path = "/v1/models"
        if provider == "anthropic":
            path += "?" + urlencode({"limit": 100, **({"after_id": cursor} if cursor else {})})
        result = request_json(provider, key, path)
        data = result.get("data")
        if not isinstance(data, list) or len(data) > 2048:
            raise ProviderError("모델 목록의 형식을 읽지 못했습니다. 다시 불러와주세요.")
        for item in data:
            if not isinstance(item, dict):
                continue
            model = item.get("id")
            if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", model):
                continue
            if provider == "openai":
                if not re.match(r"^(?:gpt-(?:[56](?:\.[0-9]+)?|4\.1|4o)|o3|o4-mini)(?:-|$)", model):
                    continue
                if any(
                    part in model
                    for part in (
                        "audio",
                        "realtime",
                        "transcribe",
                        "tts",
                        "search",
                        "codex",
                        "chat",
                        "pro",
                        "instruct",
                    )
                ):
                    continue
                if model == "gpt-4o-2024-05-13":
                    continue
            elif not model.startswith("claude-"):
                continue
            if item.get("lifecycle") in ("deprecated", "retired"):
                continue
            capabilities = item.get("capabilities")
            if (
                provider == "anthropic"
                and not isinstance(capabilities, dict)
                and not re.match(
                    r"^claude-(?:opus|sonnet|haiku|fable|mythos)-(?:4-[5-9]|[5-9])(?:-|$)", model
                )
            ):
                continue
            if isinstance(capabilities, dict) and any(
                isinstance(capabilities.get(feature), dict)
                and capabilities[feature].get("supported") is False
                for feature in ("vision", "structured_outputs")
            ):
                continue
            name = item.get("display_name")
            models[model] = ModelOption(
                id=model,
                name=name[:256] if isinstance(name, str) and name else model_name(model),
                reasoning_options=reasoning_options(provider, model, item),
            )
            if len(models) >= 512:
                break
        if provider != "anthropic" or result.get("has_more") is not True or len(models) >= 512:
            break
        next_cursor = result.get("last_id")
        if not isinstance(next_cursor, str) or len(next_cursor) > 128 or next_cursor == cursor:
            break
        cursor = next_cursor
    if not models:
        raise ProviderError("이 키에서 편집에 사용할 수 있는 모델을 찾지 못했습니다.")
    return ModelCatalog(models=sorted(models.values(), key=lambda item: item.id, reverse=True))


def apply_reasoning(body, provider, model, effort):
    if effort == "auto":
        return body
    if provider == "openai":
        body["reasoning"] = {"effort": effort}
    else:
        body.setdefault("output_config", {})["effort"] = effort
        if not model.startswith("claude-opus-4-5"):
            body["thinking"] = {"type": "adaptive"}
    return body
