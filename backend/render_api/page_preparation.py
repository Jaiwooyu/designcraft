"""One queued operation: native observations, per-page blank IDMLs and atomic registration."""

import json
import math
import shutil
import sys
from uuid import uuid4

from fastapi import HTTPException

from .editorial_engine import digest, write_json
from .editorial_models import TemplateInput


def ad_slots(advertising, page_bounds):
    """Keep detected footprints as separate slots; collapse duplicates/contained objects only."""
    rectangles = []
    for region in advertising.get("regions", []):
        rect = region["clipped_bounds_pt"]
        if rect[2] > rect[0] and rect[3] > rect[1] and rect not in rectangles:
            rectangles.append(rect)
    outer = [
        r
        for r in rectangles
        if not any(
            r != other
            and other[0] <= r[0]
            and other[1] <= r[1]
            and other[2] >= r[2]
            and other[3] >= r[3]
            for other in rectangles
        )
    ]
    if len(outer) > 32 or advertising.get("truncated"):
        raise ValueError("광고 후보 영역이 32곳을 초과해 자동 등록할 수 없습니다.")
    return {
        f"광고 {index + 1}": {
            "x": r[0] + page_bounds[0],
            "y": r[1] + page_bounds[1],
            "width": r[2] - r[0],
            "height": r[3] - r[1],
        }
        for index, r in enumerate(sorted(outer, key=lambda r: (r[1], r[0])))
    }


def fixed_ad_slots(advertising, slots, page_bounds):
    """Slots containing explicitly fixed artwork or curated fixed-region markers."""
    fixed = []
    for region in advertising.get("regions", []):
        if not any(
            str(e.get("value", "")).startswith(
                ("designcraft:fixed-ad:", "designcraft:fixed-ad-region:")
            )
            for e in region.get("evidence", [])
            if e.get("field") == "name"
        ):
            continue
        x0, y0, x1, y1 = region["clipped_bounds_pt"]
        x0, x1 = x0 + page_bounds[0], x1 + page_bounds[0]
        y0, y1 = y0 + page_bounds[1], y1 + page_bounds[1]
        for key, rect in slots.items():
            if (
                rect["x"] <= x0
                and rect["y"] <= y0
                and rect["x"] + rect["width"] >= x1
                and rect["y"] + rect["height"] >= y1
            ):
                fixed.append(key)
    return sorted(set(fixed))


def enqueue(service, db, project, source_id, page_numbers=None):
    source = service.asset(db, source_id, project, {"source", "template"})
    # Repeated clicks reuse the same in-flight/completed operation; failures may be retried.
    fonts = service.project_fonts(db, project)
    for item in service.store.list(db, project, "analysis", 10000, 0)["items"]:
        snapshot = item["data"]["snapshot"]
        if (
            snapshot.get("prepare_pages")
            and snapshot["source"]["data"]["sha256"] == source["data"]["sha256"]
            and snapshot["source"]["data"]["original_name"] == source["data"]["original_name"]
            and [f["id"] for f in snapshot["fonts"]] == [f["id"] for f in fonts]
            and snapshot.get("page_numbers") == page_numbers
            and item["data"]["status"] in {"queued", "running", "succeeded"}
        ):
            service.store.update(db, source, {**source["data"], "page_preparation_id": item["id"]})
            return item
    service.capacity(db)
    result = service.store.create(
        db,
        project,
        "analysis",
        {
            "status": "queued",
            "error": None,
            "files": [],
            "snapshot": {
                "prepare_pages": True,
                "source": source,
                "page_numbers": page_numbers,
                "policy": service.policy(db, project),
                "fonts": fonts,
            },
        },
    )
    service.store.update(
        db,
        source,
        {**source["data"], "page_preparation_id": result["id"]},
        event="page_preparation_queued",
    )
    return result


def prepare(engine, snapshot, asset_path, work, cancel, records):
    if snapshot.get("fonts"):
        return prepare(
            engine.with_fonts(snapshot["fonts"], asset_path, work),
            {**snapshot, "fonts": []},
            asset_path,
            work,
            cancel,
            records,
        )
    source = snapshot["source"]
    input_path = asset_path(source)
    analysis = engine.analyze(
        {"sources": [{"asset": source, "issue": None}], "policy": snapshot["policy"]},
        asset_path,
        work,
        cancel,
        records,
    )
    document = engine.inspect(input_path, work, cancel, records)
    pages = [(spread, page) for spread in document["spreads"] for page in spread["pages"]]
    if not 1 <= len(pages) <= 64:
        raise ValueError("한 파일에서 1~64면까지 준비할 수 있습니다.")
    numbers = snapshot.get("page_numbers")
    if numbers is not None and len(numbers) != len(pages):
        raise ValueError("지정한 면 번호 수가 원본의 페이지 수와 다릅니다.")
    from .config import ROOT

    code = (
        "import sys;from pathlib import Path;sys.path.insert(0,sys.argv.pop(1));"
        "from render_api.page_profiles import build;"
        "build(Path(sys.argv[1]),sys.argv[2],sys.argv[3],sys.argv[4],Path(sys.argv[5]))"
    )
    engine.command(
        [
            sys.executable,
            "-c",
            code,
            ROOT / "backend",
            work / "source-001.json",
            source["data"]["original_name"],
            source["id"],
            source["data"]["sha256"],
            work,
        ],
        work,
        cancel,
        records,
    )
    with (work / "page-profiles.json").open("rb") as stream:
        raw = stream.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise ValueError("면별 분석 요약이 크기 제한을 초과했습니다.")
    profiles = json.loads(raw)
    if len(profiles) != len(pages):
        raise ValueError("분석 결과와 IDML의 페이지 수가 다릅니다.")
    output = []
    for index, (spread, page) in enumerate(pages):
        if cancel.is_set():
            raise RuntimeError("Cancelled")
        profile = profiles[index]
        profile["observations"]["page_origin"] = page["bounds"][:2]
        number = numbers[index] if numbers else profile["printed_page"]
        if number is not None and not 1 <= number <= 999:
            number = None
        directory = work / f"page-{index + 1:03}"
        directory.mkdir()
        target = directory / "template.idml"
        params = {"page": index, "path": str(target)}
        # A curated source can explicitly mark a document-page graphic as fixed ad
        # artwork. Preserve only that explicit designation, never guess from filenames.
        pending = list(spread["items"])
        fixed_ads, body_styles, title_styles, article_tops, fixed_regions, count = (
            set(),
            set(),
            set(),
            set(),
            [],
            0,
        )
        identity_formats = set()
        while pending:
            item = pending.pop()
            count += 1
            if count > 50000:
                raise ValueError("템플릿 항목 수가 제한을 초과했습니다.")
            pending.extend(item.get("children", []))
            if item.get("name", "").startswith("designcraft:fixed-ad:") and "asset" in item:
                fixed_ads.add(item["id"])
            name = item.get("name", "")
            if name.startswith("designcraft:body-style:"):
                body_styles.add(name.removeprefix("designcraft:body-style:"))
            if name.startswith("designcraft:title-style:"):
                title_styles.add(name.removeprefix("designcraft:title-style:"))
            if name.startswith("designcraft:article-top:"):
                try:
                    article_tops.add(float(name.removeprefix("designcraft:article-top:")))
                except ValueError:
                    raise ValueError("기사 시작 위치가 올바르지 않습니다.") from None
            if name.startswith("designcraft:identity-format:"):
                identity_formats.add(name.removeprefix("designcraft:identity-format:"))
            if name.startswith("designcraft:fixed-region:"):
                bounds = item.get("bounds", [])
                if (
                    len(fixed_regions) >= 32
                    or len(bounds) != 4
                    or any(
                        not isinstance(value, (int, float)) or not math.isfinite(value)
                        for value in bounds
                    )
                ):
                    raise ValueError("고정 영역의 위치가 올바르지 않습니다.")
                x0, y0, x1, y1 = bounds
                px0, py0, px1, py1 = page["bounds"]
                if not (px0 <= x0 < x1 <= px1 and py0 <= y0 < y1 <= py1):
                    raise ValueError("고정 영역이 지면 범위를 벗어났습니다.")
                fixed_regions.append([x0 - px0, y0 - py0, x1 - px0, y1 - py0])
        if (
            len(body_styles) > 1
            or len(title_styles) > 1
            or any(name not in document["paragraphStyles"] for name in body_styles | title_styles)
        ):
            raise ValueError("지정된 단락 스타일을 템플릿에서 찾지 못했습니다.")
        if len(article_tops) > 1 or any(
            not math.isfinite(top) or not 0 <= top < page["bounds"][3] - page["bounds"][1]
            for top in article_tops
        ):
            raise ValueError("기사 시작 위치가 지면 범위를 벗어났습니다.")
        if identity_formats - {"ko-newspaper", "ko-front"} or len(identity_formats) > 1:
            raise ValueError("지원하지 않는 머리말 표기 형식입니다.")
        if fixed_ads:
            params["keepGraphics"] = sorted(fixed_ads)
        if number is not None:
            params["pageNumber"] = number
        bindings = engine.cli(
            [{"command": "file.exportTemplate", "params": params}],
            input_path,
            None,
            directory,
            cancel,
            records,
        )[0]
        # Source frame names need not exist. Explicitly name cleared text/photo frames
        # so future plans can replace them, while keeping decorative objects untouched.
        pending = list(spread["items"])
        editable, count = set(), 0
        while pending:
            item = pending.pop()
            count += 1
            if count > 50000:
                raise ValueError("템플릿 항목 수가 제한을 초과했습니다.")
            pending.extend(item.get("children", []))
            if (
                item["id"] not in fixed_ads
                and not item.get("locked")
                and ("story" in item or "asset" in item)
            ):
                editable.add(item["id"])
        renames, names = [], []
        for binding in bindings["templateBindings"]:
            if binding["sourceItem"] in editable:
                name = f"page-library:{source['id']}:{index}:{binding['sourceItem']}"
                names.append(name)
                renames.append(
                    {
                        "command": "object.rename",
                        "params": {"id": binding["templateItem"], "name": name},
                    }
                )
        if len(names) > 512:
            raise ValueError("한 면의 편집 프레임은 최대 512개까지 지원합니다.")
        if renames:
            engine.cli(renames, target, target, directory, cancel, records)
        prepared = engine.inspect(target, directory, cancel, records)
        prepared_pages = [page for spread in prepared["spreads"] for page in spread["pages"]]
        if len(prepared_pages) != 1:
            raise ValueError("추출한 템플릿이 단일 지면이 아닙니다.")
        template_bounds = prepared_pages[0]["bounds"]
        profile["observations"]["template_page_origin"] = template_bounds[:2]
        advertising = profile["observations"]["advertising"]
        slots = ad_slots(advertising, template_bounds)
        profile["observations"]["fixed_ad_slots"] = fixed_ad_slots(
            advertising, slots, template_bounds
        )
        if body_styles:
            profile["observations"]["body_paragraph_style"] = next(iter(body_styles))
        if title_styles:
            profile["observations"]["title_paragraph_style"] = next(iter(title_styles))
        if article_tops:
            profile["observations"]["article_top_pt"] = template_bounds[1] + next(
                iter(article_tops)
            )
        if fixed_regions:
            x, y = template_bounds[:2]
            profile["observations"]["fixed_regions"] = [
                [r[0] + x, r[1] + y, r[2] + x, r[3] + y] for r in fixed_regions
            ]
        if identity_formats:
            profile["observations"]["identity_format"] = next(iter(identity_formats))
        write_json(directory / "bindings.json", {k: v for k, v in bindings.items() if k != "path"})
        guide = f"{number}면" if number else f"면 번호 확인 필요 · 내부 {index + 1}페이지"
        guide += f" 원본 관찰: {page['bounds']}. 단 수 {page.get('columns', '미측정')}. "
        guide += "분석 관찰은 사용자 편집 규칙과 별도입니다. 광고와 고정 요소는 검토해주세요."
        output.append(
            {
                "printed_page": number,
                "source_page_index": index,
                "ad_slots": slots,
                "entry": target.relative_to(work).as_posix(),
                "replaceable_names": names,
                "guide": guide,
                "observations": profile["observations"],
                "identity": {**profile["identity"], "user_override": bool(numbers)},
                "warnings": bindings.get("warnings", [])[:16],
            }
        )
        engine.check_quota(work)
    return {
        "pages": output,
        "analysis": analysis,
        "grouping": "printed_page",
        "scope": "Source observations only; user-authored policy remains separate.",
    }


def publish(service, db, resource, result, staged):
    pages = result.get("pages", [])
    if not 1 <= len(pages) <= 64:
        raise ValueError("생성한 면별 템플릿 수가 올바르지 않습니다.")
    store = service.store
    if db.execute("SELECT count(*) FROM resources").fetchone()[0] + 2 * len(pages) > store.limit:
        raise HTTPException(429, "면별 템플릿을 등록할 저장 공간 한도에 도달했습니다.")
    published = []
    work = service.work_path(resource)
    for item in pages:
        source = (work / item["entry"]).resolve()
        if not source.is_relative_to(work.resolve()) or source.is_symlink() or not source.is_file():
            raise ValueError("생성한 템플릿 경로가 올바르지 않습니다.")
        key = uuid4().hex
        directory = store.path("assets", key)
        directory.mkdir()
        staged.append(directory)
        target = directory / "template.idml"
        shutil.copyfile(source, target)
        asset = store.create(
            db,
            resource["project_id"],
            "asset",
            {
                "type": "template",
                "original_name": f"page-{item['printed_page'] or 'unknown'}.idml",
                "entry": target.name,
                "size": target.stat().st_size,
                "sha256": digest(target),
                "source_analysis_id": resource["id"],
            },
            key,
        )
        metadata = {
            "printed_page": item["printed_page"],
            "source_page_index": item["source_page_index"],
            "source_asset_id": resource["data"]["snapshot"]["source"]["id"],
            "source_name": resource["data"]["snapshot"]["source"]["data"]["original_name"],
            "identity": item["identity"],
            "warnings": item["warnings"],
            "profile_url": (
                f"/api/resources/{resource['id']}/files/"
                f"profile-{item['source_page_index'] + 1:03}.json"
            ),
        }
        body = TemplateInput(
            name=f"{item['printed_page']}면 템플릿"
            if item["printed_page"]
            else f"면 번호 확인 필요 · 내부 {item['source_page_index'] + 1}페이지",
            asset_id=asset["id"],
            analysis_id=resource["id"],
            printed_page=item["printed_page"],
            ad_slots=item["ad_slots"],
            ad_defaults={key: True for key in item["ad_slots"]},
            guide=item["guide"],
            replaceable_names=item["replaceable_names"],
            observations={"page_library": metadata, "source_analysis": item["observations"]},
        )
        template_data = json.loads(body.model_dump_json())
        # Store references in the same canonical form as Store/resource deletion checks.
        template_data.update(asset_id=asset["id"], analysis_id=resource["id"])
        template = store.create(db, resource["project_id"], "template", template_data)
        published.append(
            {
                "printed_page": item["printed_page"],
                "template_id": template["id"],
                "source_page_index": item["source_page_index"],
            }
        )
    return {**result, "templates": published}
