"""Explicit model inputs: no private asset paths, server credentials or execution logs."""

import threading
from dataclasses import replace
from uuid import uuid4

from .editorial_engine import NativeEngine, identity_display
from .editorial_models import Plan
from .model_provider import ProviderError
from .photo_geometry import photo_geometry


def provider_context(service, resource, *, attempt=None):
    data = resource["data"]
    snapshot = data["snapshot"]
    template = snapshot["template"]["data"]
    base = attempt if attempt is not None else data.get("base_attempt")
    if base is not None and (not isinstance(base, int) or not 1 <= base <= len(data["attempts"])):
        raise ProviderError("검토할 편집 시도를 찾을 수 없습니다.")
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
        cancel, records = threading.Event(), []
        if snapshot.get("fonts"):
            engine = engine.with_fonts(snapshot["fonts"], service.asset_path, work)
        document = engine.inspect(source, work, cancel, records)
        typography = engine.typography(source, work, cancel, records)
        pages = [(spread, page) for spread in document["spreads"] for page in spread["pages"]]
        spread, page = pages[template["page_index"]]
    except (OSError, ValueError, RuntimeError, KeyError, IndexError, TypeError) as error:
        raise ProviderError(
            "템플릿의 지면·서식·폰트를 읽지 못했습니다. 템플릿과 편집 서버를 확인해주세요."
        ) from error
    names = set(template["replaceable_names"]) if not base else set()
    for slot, objects in template.get("ad_slot_names", {}).items():
        if not snapshot["request"]["ads"][slot]:
            names.update(objects)
    # Only geometry and explicit removability cross the provider boundary. Contents of
    # fixed/advertising stories, local filenames and native command records stay local.
    items = []
    pending = list(spread["items"])
    while pending:
        item = pending.pop()
        pending.extend(item.get("children", []))
        if len(items) + len(pending) > 50000:
            raise ProviderError("템플릿의 항목 수가 모델 입력 한도를 초과했습니다.")
        name = item.get("name", "")
        items.append(
            {
                **{
                    key: item[key]
                    for key in ("id", "story", "bounds", "kind", "locked", "textFrame")
                    if key in item
                },
                "replaceable": name in names or name.startswith(f"editorial-api:{resource['id']}:"),
            }
        )
    observations = template.get("observations", {}).get("source_analysis", {})
    origin = observations.get("template_page_origin", page["bounds"][:2])
    for bounds in observations.get("fixed_parent_text_bounds", []):
        if len(bounds) == 4:
            items.append(
                {
                    "bounds": [
                        bounds[0] + origin[0],
                        bounds[1] + origin[1],
                        bounds[2] + origin[0],
                        bounds[3] + origin[1],
                    ],
                    "kind": "fixed_parent_text",
                    "replaceable": False,
                }
            )
    previous = data["attempts"][base - 1] if base else None
    qa = (previous or {}).get("qa") or {}
    photos = []
    assets = snapshot.get("assets", {})
    measured = 0
    for decision in snapshot["request"].get("photos", []):
        for asset_id in decision.get("asset_ids", []):
            if measured >= 128:
                break
            measured += 1
            asset = assets.get(asset_id)
            if not asset:
                continue
            try:
                dimensions = photo_geometry(service.asset_path(asset))
            except (OSError, ValueError, RuntimeError) as error:
                raise ProviderError("선택한 사진의 파일을 읽지 못했습니다.") from error
            if dimensions:
                photos.append({"asset_id": asset_id, **dimensions})
    return {
        "job": {"id": resource["id"], "version": resource["version"]},
        "request": snapshot["request"],
        "identity_display": identity_display(snapshot),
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
            "photo_assets": photos,
            "bounds_format": "[left, top, right, bottom] in spread points",
        },
        "typography": typography,
        "policy": snapshot["policy"],
        "clarifications": data.get("clarifications", []),
        "revision_requests": data.get("revision_requests", []),
        "previous_plan": previous["plan"] if previous else None,
        "render_feedback": {
            key: qa[key]
            for key in (
                "overset_stories",
                "overset_details",
                "missing_font_families",
                "source_text_preserved",
                "export_reopened",
                "editorial_quality",
                "font_faces",
            )
            if key in qa
        },
        "plan_schema": Plan.model_json_schema(),
    }
