"""Explicit model inputs: no private asset paths, server credentials or execution logs."""

import threading
from dataclasses import replace
from uuid import uuid4

from .editorial_engine import NativeEngine
from .editorial_models import Plan
from .model_provider import ProviderError


def provider_context(service, resource):
    data = resource["data"]
    snapshot = data["snapshot"]
    template = snapshot["template"]["data"]
    base = data.get("base_attempt")
    source = (
        service.work_path(resource, base) / "layout.idml"
        if base
        else service.asset_path(snapshot["template_asset"])
    )
    work = service.store.path("planning", resource["id"], uuid4().hex)
    work.mkdir(parents=True)
    engine = NativeEngine(
        replace(service.settings, timeout_seconds=min(service.settings.timeout_seconds, 20))
    )
    try:
        document = engine.inspect(source, work, threading.Event(), [])
        pages = [(spread, page) for spread in document["spreads"] for page in spread["pages"]]
        spread, page = pages[template["page_index"]]
    except (OSError, ValueError, RuntimeError, KeyError, IndexError, TypeError) as error:
        raise ProviderError(
            "템플릿의 지면 크기를 읽지 못했습니다. 템플릿과 편집 서버를 확인해주세요."
        ) from error
    names = set(template["replaceable_names"]) if not base else set()
    for slot, objects in template.get("ad_slot_names", {}).items():
        if not snapshot["request"]["ads"][slot]:
            names.update(objects)
    # Only geometry and explicit removability cross the provider boundary. Contents of
    # fixed/advertising stories, local filenames and native command records stay local.
    items = []
    for item in spread["items"]:
        name = item.get("name", "")
        items.append(
            {
                **{key: item[key] for key in ("bounds", "kind", "locked") if key in item},
                "replaceable": name in names or name.startswith(f"editorial-api:{resource['id']}:"),
            }
        )
    return {
        "job": {"id": resource["id"], "version": resource["version"]},
        "request": snapshot["request"],
        "articles": [{"id": article["id"], **article["data"]} for article in snapshot["articles"]],
        "template": {
            key: template[key] for key in ("page_index", "guide", "observations", "ad_slots")
        },
        "geometry": {
            "page_bounds": page["bounds"],
            **{
                key: page[key]
                for key in ("margins", "columns", "gutter", "columnRects")
                if key in page
            },
            "objects": items,
            "bounds_format": "[left, top, right, bottom] in spread points",
        },
        "policy": snapshot["policy"],
        "clarifications": data.get("clarifications", []),
        "revision_requests": data.get("revision_requests", []),
        "previous_plan": data["attempts"][-1]["plan"] if data["attempts"] else None,
        "plan_schema": Plan.model_json_schema(),
    }
