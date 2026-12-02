"""Provider requests are mocked; no live credentials or billable calls."""

import json

import pytest
from pydantic import SecretStr
from test_editorial import setup_job

from render_api import model_provider
from render_api.editorial_models import ClarificationRequest, Plan
from render_api.model_connections import ModelConnections
from render_api.model_provider import PROVIDERS, ProviderError, ProviderPlanner

KEYS = {"openai": "synthetic-openai-secret", "anthropic": "synthetic-anthropic-secret"}


def connection(provider, version=0, key=True):
    return {
        "expected_version": version,
        "provider": provider,
        "model": PROVIDERS[provider]["default_model"],
        "api_key": KEYS[provider] if key else None,
    }


def test_save_switch_restore_remove_and_no_public_keys(api, monkeypatch):
    seen = []

    def check(planner):
        seen.append((planner.provider, planner._key.get_secret_value()))

    monkeypatch.setattr(ProviderPlanner, "check", check)
    with api() as (client, _):
        assert not client.get("/api/model-connection").json()["configured"]
        for version, provider in enumerate(PROVIDERS):
            response = client.put("/api/model-connection", json=connection(provider, version))
            assert response.status_code == 200, response.text
            assert response.headers["cache-control"] == "no-store"
            assert response.json()["provider"] == provider
            assert all(key not in response.text for key in KEYS.values())
        switched = client.put("/api/model-connection", json=connection("openai", 2, False))
        assert switched.status_code == 200
        assert seen[-1] == ("openai", KEYS["openai"])
        assert client.get("/api/capabilities").json()["model"]["configured"]
        assert client.get("/api/projects").json()["total"] == 0
        private = client.app.state.editorial.model_connections.path
        assert private.is_file()
        assert not list(private.parent.glob("model-connection.json.*.tmp"))
    with api() as (client, _):
        state = client.get("/api/model-connection").json()
        assert state["provider"] == "openai"
        assert all(p["has_key"] for p in state["providers"])
        assert client.delete("/api/model-connection/openai?expected_version=2").status_code == 409
        deleted = client.delete("/api/model-connection/openai?expected_version=3")
        assert deleted.status_code == 200
        assert not deleted.json()["configured"]
        assert not client.get("/api/capabilities").json()["model"]["configured"]
        assert KEYS["openai"] not in private.read_text()
        assert KEYS["anthropic"] in private.read_text()


def test_validation_and_failed_check_preserve_connection(api, monkeypatch):
    monkeypatch.setattr(ProviderPlanner, "check", lambda self: None)
    with api() as (client, _):
        assert client.put("/api/model-connection", json=connection("openai")).status_code == 200
        invalid = {**connection("anthropic", 1), "provider": KEYS["anthropic"]}
        response = client.put("/api/model-connection", json=invalid)
        assert response.status_code == 422
        assert KEYS["anthropic"] not in response.text

        def reject(self):
            raise ProviderError("API 키 또는 선택한 모델의 사용 권한을 확인해주세요.")

        monkeypatch.setattr(ProviderPlanner, "check", reject)
        response = client.put("/api/model-connection", json=connection("anthropic", 1))
        assert response.status_code == 400
        state = client.get("/api/model-connection").json()
        assert state["version"] == 1 and state["provider"] == "openai"
        assert client.get("/api/capabilities").json()["model"]["adapter"].startswith("openai:")


def test_invalid_private_file_does_not_crash_or_echo_secrets(tmp_path):
    path = tmp_path / "model-connection.json"
    path.write_text(
        json.dumps(
            {
                "providers": {"openai": {"model": "x", "api_key": "bad key"}},
                "version": 1,
                "active": "openai",
            }
        )
    )
    manager = ModelConnections(path)
    manager.load()
    assert not manager.state().configured and manager.state().error
    assert "bad key" not in manager.state().model_dump_json()


@pytest.mark.parametrize("provider", PROVIDERS)
def test_provider_plan_protocol_and_local_validation(provider, monkeypatch):
    article = "00000000000000000000000000000001"
    plan = {
        "expected_version": 1,
        "text": [
            {
                "article_id": article,
                "field": "body",
                "frames": [{"x": 10, "y": 10, "width": 100, "height": 100}],
            }
        ],
    }
    decision = {"plan": plan, "questions": []}
    calls = []

    def request(provider, key, path, body=None):
        calls.append((path, body))
        encoded = json.dumps(decision)
        if provider == "openai":
            return {
                "status": "completed",
                "output": [
                    {"type": "message", "content": [{"type": "output_text", "text": encoded}]}
                ],
            }
        return {"stop_reason": "end_turn", "content": [{"type": "text", "text": encoded}]}

    monkeypatch.setattr(model_provider, "request_json", request)
    planner = ProviderPlanner(
        provider, PROVIDERS[provider]["default_model"], SecretStr(KEYS[provider])
    )
    assert isinstance(planner.plan({"job": {"version": 3}}), Plan)
    path, body = calls[-1]
    assert path == ("/v1/responses" if provider == "openai" else "/v1/messages")
    assert KEYS[provider] not in json.dumps(body)
    schema = (
        body["text"]["format"]["schema"]
        if provider == "openai"
        else body["output_config"]["format"]["schema"]
    )
    assert schema["additionalProperties"] is False
    decision.update(plan=None, questions=[{"id": "section", "prompt": "면명을 확인해주세요."}])
    assert isinstance(planner.plan({"job": {"version": 3}}), ClarificationRequest)
    decision.update(plan=plan, questions=[])
    plan["text"][0]["frames"][0]["width"] = -1
    with pytest.raises(ProviderError, match="형식"):
        planner.plan({"job": {"version": 3}})


def test_connected_request_uses_geometry_without_private_paths(api, monkeypatch):
    from render_api.editorial_engine import NativeEngine

    monkeypatch.setattr(ProviderPlanner, "check", lambda self: None)
    monkeypatch.setattr(
        NativeEngine,
        "typography",
        lambda *args: {
            "paragraph_styles": ["Source body"],
            "character_styles": ["Source title"],
            "fonts": [{"family": "Source Serif", "style": "Bold", "missing": False}],
        },
    )
    monkeypatch.setattr(
        NativeEngine,
        "inspect",
        lambda *args: {
            "spreads": [
                {
                    "pages": [{"bounds": [0, 0, 612, 792]}],
                    "items": [
                        {
                            "bounds": [0, 0, 20, 20],
                            "name": "old-header",
                            "locked": False,
                            "text": "fixed text must stay local",
                        }
                    ],
                }
            ]
        },
    )
    captured = []

    def plan(self, context):
        captured.append(context)
        return ClarificationRequest(
            expected_version=context["job"]["version"],
            questions=[{"id": "confirm", "prompt": "배치를 확인해주세요."}],
        )

    monkeypatch.setattr(ProviderPlanner, "plan", plan)
    with api() as (client, _):
        assert client.put("/api/model-connection", json=connection("openai")).status_code == 200
        ctx = setup_job(client)
        job_id = ctx["job"]["id"]
        response = client.post(f"/api/edit-jobs/{job_id}/request-plan")
        assert response.status_code == 202, response.text
        assert response.json()["data"]["status"] == "awaiting_input"
        context = captured[0]
        assert context["geometry"]["page_bounds"] == [0, 0, 612, 792]
        assert context["geometry"]["objects"][0]["replaceable"]
        assert context["typography"]["paragraph_styles"] == ["Source body"]
        assert context["typography"]["fonts"][0]["style"] == "Bold"
        assert context["articles"][0]["body"] == ctx["article_data"]["body"]
        encoded = json.dumps(context)
        for secret in (
            *KEYS.values(),
            "fixed text must stay local",
            "download_url",
            "entry",
        ):
            assert secret not in encoded
        assert context["policy"]["data"]["rules"] == ctx["policy"]["data"]["rules"]


@pytest.mark.parametrize("mode", ["normalize", "retry", "duplicate", "photo_retry"])
def test_ai_plan_normalization_and_bounded_retry(api, monkeypatch, mode):
    monkeypatch.setattr(
        "render_api.editorial_api.provider_context",
        lambda service, resource: {"job": {"version": resource["version"]}},
    )
    planner = ProviderPlanner("openai", "test", SecretStr(KEYS["openai"]))
    calls = []
    with api(planner=planner) as (client, _):
        ctx = setup_job(client)
        original = ctx["plan"]

        def plan(context):
            calls.append(context)
            data = json.loads(json.dumps(original))
            body = next(item for item in data["text"] if item["field"] == "body")
            body["photo_asset_id"] = ctx["photo"]
            if mode == "retry" and len(calls) == 1:
                data["text"] = [item for item in data["text"] if item["field"] != "reporter"]
            if mode == "duplicate":
                data["text"].append(dict(body))
            if mode == "photo_retry" and len(calls) == 1:
                data["photos"] = []
            return Plan.model_validate(data)

        monkeypatch.setattr(planner, "plan", plan)
        response = client.post(f"/api/edit-jobs/{ctx['job']['id']}/request-plan")
        if mode == "duplicate":
            assert response.status_code == 422
            assert "중복" in response.json()["detail"]
            assert len(calls) == 2
            return
        assert response.status_code == 202, response.text
        saved = response.json()["data"]["attempts"][0]["plan"]
        assert (
            next(item for item in saved["text"] if item["field"] == "body")["photo_asset_id"]
            is None
        )
        assert next(item for item in saved["text"] if item["field"] == "caption")["photo_asset_id"]
        if mode in {"retry", "photo_retry"}:
            assert len(calls) == 2
            feedback = calls[1]["validation_feedback"]
            if mode == "retry":
                assert "기자명" in feedback["message"]
            else:
                assert feedback["photo_placement_issues"]["missing"] == [
                    {"article_id": ctx["article"], "asset_id": ctx["photo"]}
                ]
        else:
            assert len(calls) == 1


def test_manual_plan_does_not_silently_change_photo_references(api):
    with api() as (client, _):
        ctx = setup_job(client)
        body = next(item for item in ctx["plan"]["text"] if item["field"] == "body")
        body["photo_asset_id"] = ctx["photo"]
        response = client.post(f"/api/edit-jobs/{ctx['job']['id']}/plan", json=ctx["plan"])
        assert response.status_code == 422
        assert "본문" in response.json()["detail"]


@pytest.mark.parametrize("mode", ["empty", "nonempty", "unknown", "duplicate"])
def test_ai_caption_cleanup_preserves_source_and_rejects_ambiguous(api, monkeypatch, mode):
    monkeypatch.setattr(
        "render_api.editorial_api.provider_context",
        lambda service, resource: {"job": {"version": resource["version"]}},
    )
    planner = ProviderPlanner("openai", "test", SecretStr(KEYS["openai"]))
    with api(planner=planner) as (client, _):
        ctx = setup_job(client)
        if mode == "empty":
            store = client.app.state.editorial.store
            with store.transaction() as db:
                job = store.get(db, ctx["job"]["id"], "edit-job")
                job["data"]["snapshot"]["articles"][0]["data"]["photos"][0]["caption"] = ""
                store.update(db, job, job["data"])

        def plan(context):
            value = json.loads(json.dumps(ctx["plan"]))
            caption = next(item for item in value["text"] if item["field"] == "caption")
            if mode == "unknown":
                caption["photo_asset_id"] = ctx["article"]
            if mode == "duplicate":
                value["text"].append(dict(caption))
            return Plan.model_validate(value)

        monkeypatch.setattr(planner, "plan", plan)
        response = client.post(f"/api/edit-jobs/{ctx['job']['id']}/request-plan")
        if mode in {"unknown", "duplicate"}:
            assert response.status_code == 422
        else:
            assert response.status_code == 202, response.text
            items = response.json()["data"]["attempts"][0]["plan"]["text"]
            captions = [item for item in items if item["field"] == "caption"]
            assert len(captions) == (0 if mode == "empty" else 1)


@pytest.mark.parametrize("always_invalid", [False, True])
def test_invalid_provider_output_retries_once_without_exposing_values(
    api, monkeypatch, always_invalid
):
    monkeypatch.setattr(
        "render_api.editorial_api.provider_context",
        lambda service, resource: {"job": {"version": resource["version"]}},
    )
    planner = ProviderPlanner("openai", "test", SecretStr(KEYS["openai"]))
    calls = []
    with api(planner=planner) as (client, _):
        ctx = setup_job(client)

        def request(provider, key, path, body=None):
            calls.append(body)
            plan = json.loads(json.dumps(ctx["plan"]))
            if len(calls) == 1 or always_invalid:
                plan["text"][0]["frames"][0]["width"] = -5
                plan["rationale"] = "private manuscript marker"
            return {
                "status": "completed",
                "output": [
                    {
                        "type": "message",
                        "content": [
                            {
                                "type": "output_text",
                                "text": json.dumps({"plan": plan, "questions": []}),
                            }
                        ],
                    }
                ],
            }

        monkeypatch.setattr(model_provider, "request_json", request)
        response = client.post(f"/api/edit-jobs/{ctx['job']['id']}/request-plan")
        assert len(calls) == 2
        feedback = json.loads(calls[1]["input"])["validation_feedback"]["message"]
        assert "width" in feedback and "허용 범위" in feedback
        assert "private manuscript marker" not in feedback
        if always_invalid:
            assert response.status_code == 502
            assert "width" in response.text
            assert "private manuscript marker" not in response.text
        else:
            assert response.status_code == 202, response.text


@pytest.mark.parametrize(
    "mutation,label", [("missing", "누락"), ("extra", "선택하지 않음"), ("duplicate", "중복")]
)
def test_photo_mismatch_reports_precise_problem(api, mutation, label):
    with api() as (client, _):
        ctx = setup_job(client)
        photos = ctx["plan"]["photos"]
        if mutation == "missing":
            photos.clear()
        elif mutation == "extra":
            photos[0]["asset_id"] = ctx["article"]
        else:
            photos.append(dict(photos[0]))
        response = client.post(f"/api/edit-jobs/{ctx['job']['id']}/plan", json=ctx["plan"])
        assert response.status_code == 422
        assert label in response.json()["detail"]
        assert ctx["article"][:8] in response.json()["detail"]


@pytest.mark.parametrize("status", [401, 429, 500])
def test_http_failures_never_echo_remote_body_or_key(monkeypatch, status):
    class Connection:
        sock = None

        def __init__(self, host, timeout):
            assert host == "api.openai.com" and timeout == 15

        def request(self, method, path, body, headers):
            assert headers["Authorization"] == "Bearer " + KEYS["openai"]

        def getresponse(self):
            return type("Response", (), {"status": status})()

        def close(self):
            pass

    monkeypatch.setattr(model_provider.http.client, "HTTPSConnection", Connection)
    with pytest.raises(ProviderError) as error:
        model_provider.request_json("openai", SecretStr(KEYS["openai"]), "/v1/models/example")
    assert KEYS["openai"] not in str(error.value)
