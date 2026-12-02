"""Combined page preparation uses synthetic source documents only."""

import json
import subprocess
import threading

from test_editorial import native, png, result, wait  # noqa: F401, F811

from render_api import editorial_service
from render_api.editorial_engine import identity_display, placement_style
from render_api.editorial_models import Style
from render_api.page_preparation import ad_slots


def upload(client, name="23면.idml", contents=b"PK synthetic"):
    project = result(client.post("/api/projects", json={"name": "Test newspaper"}), 201)["id"]
    asset = result(
        client.post(f"/api/projects/{project}/page-imports", files={"file": (name, contents)}), 201
    )
    return project, asset, asset["data"]["page_preparation_id"]


def fake_prepare(engine, snapshot, asset_path, work, cancel, records):
    pages = []
    for index in range(2):
        directory = work / f"page-{index + 1:03}"
        directory.mkdir()
        (directory / "template.idml").write_bytes(b"PK synthetic template")
        (work / f"profile-{index + 1:03}.json").write_text('{"observed_only":true}')
        pages.append(
            {
                "printed_page": 23 + index,
                "source_page_index": index,
                "entry": f"page-{index + 1:03}/template.idml",
                "replaceable_names": [],
                "guide": "Measured source observations; no user rules inferred.",
                "observations": {},
                "identity": {},
                "warnings": [],
                "ad_slots": {"광고 1": {"x": 0, "y": 600, "width": 600, "height": 100}},
            }
        )
    return {"pages": pages}


def test_upload_prepares_all_pages_and_ads_without_issue_input(api, monkeypatch):
    monkeypatch.setattr(editorial_service, "prepare", fake_prepare)
    with api() as (client, _):
        project, asset, job_id = upload(client)
        job = wait(client, job_id)
        assert job["data"]["status"] == "succeeded", job
        templates = client.get(f"/api/projects/{project}/resources?kind=template").json()["items"]
        assert sorted(t["data"]["printed_page"] for t in templates) == [23, 24]
        template = templates[0]
        assert client.delete(f"/api/resources/{template['data']['asset_id']}").status_code == 409
        assert template["data"]["ad_defaults"] == {"광고 1": True}
        switched = result(
            client.put(
                f"/api/templates/{template['id']}/ads",
                json={
                    "expected_version": template["version"],
                    "enabled": {"광고 1": False},
                },
            )
        )
        assert switched["data"]["ad_slots"] == template["data"]["ad_slots"]
        assert switched["data"]["ad_defaults"] == {"광고 1": False}
        assert (
            client.put(
                f"/api/templates/{template['id']}/ads",
                json={
                    "expected_version": switched["version"],
                    "enabled": {},
                },
            ).status_code
            == 422
        )
        duplicate = result(
            client.post(
                f"/api/projects/{project}/page-preparations",
                json={
                    "source_asset_id": asset["id"],
                },
            ),
            202,
        )
        assert duplicate["id"] == job_id
        assert client.get(f"/api/projects/{project}/resources?kind=template").json()["total"] == 2
        assert client.get(f"/api/projects/{project}/policy").json()["data"]["rules"] == []


def test_cancel_does_not_publish_partial_templates(api, monkeypatch):
    entered, release = threading.Event(), threading.Event()

    def slow(*args):
        entered.set()
        release.wait(5)
        return fake_prepare(*args)

    monkeypatch.setattr(editorial_service, "prepare", slow)
    with api() as (client, _):
        project, _, job_id = upload(client)
        assert entered.wait(2)
        client.post(f"/api/resources/{job_id}/cancel")
        release.set()
        assert wait(client, job_id)["data"]["status"] == "cancelled"
        assert client.get(f"/api/projects/{project}/resources?kind=template").json()["total"] == 0


def test_failed_publication_is_atomic(api, monkeypatch):
    monkeypatch.setattr(editorial_service, "prepare", fake_prepare)
    with api(max_resources=4) as (client, _):
        project, _, job_id = upload(client)
        assert wait(client, job_id)["data"]["status"] == "failed"
        assert client.get(f"/api/projects/{project}/resources?kind=template").json()["total"] == 0
        assert client.get(f"/api/projects/{project}/resources?kind=asset").json()["total"] == 1


def test_ad_rectangles_keep_page_offset_and_collapse_nested_candidates():
    slots = ad_slots(
        {
            "regions": [
                {"clipped_bounds_pt": [0, 600, 300, 700]},
                {"clipped_bounds_pt": [10, 610, 100, 630]},
                {"clipped_bounds_pt": [0, 600, 300, 700]},
            ]
        },
        [612, 0, 1224, 792],
    )
    assert slots == {"광고 1": {"x": 612, "y": 600, "width": 300, "height": 100}}


def test_curated_body_style_overrides_model_font_choices_only_for_body():
    from types import SimpleNamespace

    source = Style(font_family="Other", size=9, character_style="Other", korean_char_breaks=False)
    template = {"observations": {"source_analysis": {"body_paragraph_style": "신문 본문"}}}
    actual = placement_style(SimpleNamespace(field="body", style=source), template)
    assert actual.paragraph_style == "신문 본문"
    assert actual.font_family is actual.size is actual.character_style is None
    assert actual.korean_char_breaks is None
    assert placement_style(SimpleNamespace(field="title", style=source), template) is source
    assert placement_style(SimpleNamespace(field="body", style=source), {}) is source
    template["observations"]["source_analysis"]["title_paragraph_style"] = "신문 제목"
    assert (
        placement_style(SimpleNamespace(field="title", style=source), template).paragraph_style
        == "신문 제목"
    )


def test_curated_publication_identity_formats_real_date_and_issue():
    snapshot = {
        "request": {
            "issue": 1869,
            "printed_page": 14,
            "section": "종합",
            "publication_date": "2026-11-27",
        },
        "template": {
            "data": {"observations": {"source_analysis": {"identity_format": "ko-newspaper"}}}
        },
    }
    assert identity_display(snapshot) == {
        "issue": "1869호",
        "printed_page": "14",
        "section": "종합",
        "publication_date": "2026년 11월 27일 금요일",
    }
    snapshot["request"]["publication_date"] = "unknown"
    assert identity_display(snapshot)["publication_date"] == "unknown"
    snapshot["template"]["data"]["observations"]["source_analysis"]["identity_format"] = "ko-front"
    assert identity_display(snapshot)["issue"] == "제1869호"


def test_review_detects_unresolved_preflight_errors_separately_from_overset():
    from render_api.iterative_editing import unresolved_preflight_errors

    qa = {
        "preflight": {
            "issues": [
                {"kind": "overset", "severity": "error"},
                {"kind": "missingFontStyle", "severity": "error"},
                {"kind": "rgbColor", "severity": "warning"},
            ]
        }
    }
    assert unresolved_preflight_errors(qa) == [{"kind": "missingFontStyle", "severity": "error"}]
    assert unresolved_preflight_errors({}) == []


def test_curated_article_top_rejects_content_in_header():
    import pytest
    from fastapi import HTTPException

    from render_api.editorial_models import Plan
    from render_api.editorial_service import EditorialService

    article = "12345678123456781234567812345678"
    snapshot = {
        "template": {
            "data": {
                "observations": {
                    "source_analysis": {
                        "article_top_pt": 130,
                        "fixed_regions": [[500, 20, 550, 40]],
                    }
                }
            }
        },
        "articles": [{"id": article, "data": {"title": "제목", "body": "본문", "photos": []}}],
        "request": {"photos": [{"article_id": article, "asset_ids": []}]},
    }
    plan = Plan.model_validate(
        {
            "expected_version": 1,
            "text": [
                {
                    "article_id": article,
                    "field": "title",
                    "frames": [{"x": 10, "y": 85, "width": 100, "height": 40}],
                },
                {
                    "article_id": article,
                    "field": "body",
                    "frames": [{"x": 10, "y": 150, "width": 100, "height": 100}],
                },
            ],
        }
    )
    with pytest.raises(HTTPException, match="머리말 아래"):
        EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)
    plan.text[0].frames[0].y = 130
    EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)
    data = plan.model_dump()
    data["identity"] = [{"field": "issue", "rect": {"x": 510, "y": 20, "width": 20, "height": 10}}]
    plan = Plan.model_validate(data)
    with pytest.raises(HTTPException, match="고정 영역"):
        EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)
    plan.identity[0].rect.x = 450
    EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)
    snapshot["template"]["data"]["observations"]["source_analysis"]["identity_format"] = (
        "ko-newspaper"
    )
    with pytest.raises(HTTPException, match="발행일"):
        EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)
    snapshot["template"]["data"]["observations"]["source_analysis"]["identity_format"] = "ko-front"
    with pytest.raises(HTTPException, match="발행일과 호수만"):
        EditorialService.validate_plan(None, {"snapshot": snapshot}, plan)


def test_preparation_retains_explicit_fixed_ad_graphic(native):  # noqa: F811
    with native() as (client, blank, settings):
        root = settings.data_dir.parent
        original, picture, source, script = (
            root / n for n in ("blank.idml", "ad.png", "source.idml", "ad.json")
        )
        original.write_bytes(blank)
        picture.write_bytes(png())
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "frame.create",
                        "params": {"spread": 0, "rect": [36, 620, 576, 740], "content": "graphic"},
                    },
                    {
                        "command": "file.place",
                        "params": {"path": str(picture), "frame": "$0.id", "embed": True},
                    },
                    {
                        "command": "object.rename",
                        "params": {"id": "$0.id", "name": "designcraft:fixed-ad:footer"},
                    },
                    {
                        "command": "frame.create",
                        "params": {"spread": 0, "rect": [1, 1, 2, 2], "content": "unassigned"},
                    },
                    {
                        "command": "object.rename",
                        "params": {
                            "id": "$3.id",
                            "name": "designcraft:body-style:[Basic Paragraph]",
                        },
                    },
                    {"command": "object.opacity", "params": {"ids": ["$3.id"], "opacity": 0}},
                    {
                        "command": "frame.create",
                        "params": {"spread": 0, "rect": [2, 2, 3, 3], "content": "unassigned"},
                    },
                    {
                        "command": "object.rename",
                        "params": {
                            "id": "$6.id",
                            "name": "designcraft:title-style:[Basic Paragraph]",
                        },
                    },
                    {"command": "object.opacity", "params": {"ids": ["$6.id"], "opacity": 0}},
                    {
                        "command": "frame.create",
                        "params": {"spread": 0, "rect": [3, 3, 4, 4], "content": "unassigned"},
                    },
                    {
                        "command": "object.rename",
                        "params": {"id": "$9.id", "name": "designcraft:article-top:130"},
                    },
                    {"command": "object.opacity", "params": {"ids": ["$9.id"], "opacity": 0}},
                    {
                        "command": "frame.create",
                        "params": {
                            "spread": 0,
                            "rect": [500, 20, 550, 40],
                            "content": "unassigned",
                        },
                    },
                    {
                        "command": "object.rename",
                        "params": {"id": "$12.id", "name": "designcraft:fixed-region:logo"},
                    },
                    {"command": "object.opacity", "params": {"ids": ["$12.id"], "opacity": 0}},
                    {
                        "command": "frame.create",
                        "params": {"spread": 0, "rect": [4, 4, 5, 5], "content": "unassigned"},
                    },
                    {
                        "command": "object.rename",
                        "params": {
                            "id": "$15.id",
                            "name": "designcraft:identity-format:ko-newspaper",
                        },
                    },
                    {"command": "object.opacity", "params": {"ids": ["$15.id"], "opacity": 0}},
                ]
            )
        )
        subprocess.run(
            [
                str(settings.cli),
                "script",
                str(script),
                "--in",
                str(original),
                "--export",
                str(source),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
        project, _, job_id = upload(client, "23면.idml", source.read_bytes())
        job = wait(client, job_id)
        assert job["data"]["status"] == "succeeded", job["data"].get("error")
        template = client.get(f"/api/projects/{project}/resources?kind=template").json()["items"][0]
        assert template["data"]["ad_slots"]
        assert (
            template["data"]["observations"]["source_analysis"]["body_paragraph_style"]
            == "[Basic Paragraph]"
        )
        assert (
            template["data"]["observations"]["source_analysis"]["title_paragraph_style"]
            == "[Basic Paragraph]"
        )
        assert template["data"]["observations"]["source_analysis"]["article_top_pt"] == 130
        assert (
            template["data"]["observations"]["source_analysis"]["identity_format"] == "ko-newspaper"
        )
        assert template["data"]["observations"]["source_analysis"]["fixed_regions"] == [
            [500, 20, 550, 40]
        ]
        fixed = template["data"]["observations"]["source_analysis"]["fixed_ad_slots"]
        assert fixed
        switches = {key: key not in fixed for key in template["data"]["ad_slots"]}
        assert (
            client.put(
                f"/api/templates/{template['id']}/ads",
                json={"expected_version": template["version"], "enabled": switches},
            ).status_code
            == 422
        )
        assert "designcraft:fixed-ad:footer" not in template["data"]["replaceable_names"]
        content = client.get(f"/api/assets/{template['data']['asset_id']}/download").content
        exported = root / "prepared.idml"
        exported.write_bytes(content)
        inspected = subprocess.run(
            [str(settings.cli), "run", "--in", str(exported), "--cmd", "document.inspect={}"],
            check=True,
            capture_output=True,
            text=True,
            timeout=30,
        )
        items = json.loads(inspected.stdout)["spreads"][0]["items"]
        assert any(i.get("name") == "designcraft:fixed-ad:footer" and i.get("asset") for i in items)


def test_native_analysis_and_template_with_detected_ad(native):  # noqa: F811
    with native() as (client, blank, settings):
        script = settings.data_dir.parent / "ad-source.json"
        target = settings.data_dir.parent / "ad-source.idml"
        original = settings.data_dir.parent / "original.idml"
        original.write_bytes(blank)
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "frame.create",
                        "params": {
                            "spread": 0,
                            "rect": [36, 620, 576, 740],
                            "content": "text",
                            "text": "ADVERTISEMENT",
                        },
                    },
                    {
                        "command": "object.rename",
                        "params": {"id": "$0.id", "name": "advertisement"},
                    },
                    {
                        "command": "frame.create",
                        "params": {
                            "spread": 0,
                            "rect": [300, 20, 330, 40],
                            "content": "text",
                            "text": "23",
                        },
                    },
                ]
            )
        )
        subprocess.run(
            [
                str(settings.cli),
                "script",
                str(script),
                "--in",
                str(original),
                "--export",
                str(target),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
        project, _, job_id = upload(client, name="신문.idml", contents=target.read_bytes())
        job = wait(client, job_id)
        assert job["data"]["status"] == "succeeded", job["data"].get("error")
        templates = client.get(f"/api/projects/{project}/resources?kind=template").json()["items"]
        assert len(templates) == 1
        data = templates[0]["data"]
        assert data["printed_page"] == 23 and data["ad_slots"]
        assert data["replaceable_names"]
        profile = client.get(data["observations"]["page_library"]["profile_url"]).json()
        assert profile["advertising"]["presence"] == "candidate_present"
        asset = client.get(f"/api/resources/{data['asset_id']}").json()
        assert client.get(f"/api/assets/{asset['id']}/download").content.startswith(b"PK")
        article = result(
            client.post(
                f"/api/projects/{project}/articles",
                json={
                    "title": "Headline",
                    "body": "A complete short body.",
                    "photos": [],
                },
            ),
            201,
        )
        for enabled, expected in ((True, "failed"), (False, "succeeded")):
            request = {
                "template_id": templates[0]["id"],
                "article_ids": [article["id"]],
                "issue": 2000,
                "printed_page": 23,
                "section": "News",
                "publication_date": "2026-12-02",
                "ads_reviewed": True,
                "ads": {key: enabled for key in data["ad_slots"]},
                "photos": [
                    {"article_id": article["id"], "decision": "omit", "reason": "No photos"}
                ],
            }
            job = result(client.post(f"/api/projects/{project}/edit-jobs", json=request), 201)
            plan = {
                "expected_version": job["version"],
                "text": [
                    {
                        "article_id": article["id"],
                        "field": "title",
                        "frames": [{"x": 36, "y": 630, "width": 540, "height": 30}],
                    },
                    {
                        "article_id": article["id"],
                        "field": "body",
                        "frames": [{"x": 36, "y": 670, "width": 540, "height": 50}],
                    },
                ],
                "identity": [
                    {
                        "field": field,
                        "rect": {"x": 36 + index * 135, "y": 20, "width": 130, "height": 20},
                    }
                    for index, field in enumerate(
                        ("issue", "printed_page", "section", "publication_date")
                    )
                ],
            }
            result(client.post(f"/api/edit-jobs/{job['id']}/plan", json=plan), 202)
            completed = wait(client, job["id"])
            assert completed["data"]["status"] == expected, completed["data"].get("error")


def test_native_multi_page_source_publishes_every_page(native):  # noqa: F811
    with native() as (client, _, settings):
        script = settings.data_dir.parent / "two-pages.json"
        target = settings.data_dir.parent / "two-pages.idml"
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "file.new",
                        "params": {
                            "width": 612,
                            "height": 792,
                            "pages": 2,
                            "facingPages": False,
                        },
                    }
                ]
            )
        )
        subprocess.run(
            [str(settings.cli), "script", str(script), "--export", str(target)],
            check=True,
            capture_output=True,
            timeout=30,
        )
        project, _, job_id = upload(client, "23면,24면.idml", target.read_bytes())
        job = wait(client, job_id)
        assert job["data"]["status"] == "succeeded", job["data"].get("error")
        templates = client.get(f"/api/projects/{project}/resources?kind=template").json()["items"]
        assert sorted(t["data"]["printed_page"] for t in templates) == [23, 24]


def test_native_facing_page_ad_uses_exported_template_origin(native):  # noqa: F811
    with native() as (client, _, settings):
        root = settings.data_dir.parent
        script, source, target = root / "facing.json", root / "facing.idml", root / "ad.idml"
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "file.new",
                        "params": {
                            "width": 612,
                            "height": 792,
                            "pages": 3,
                            "facingPages": True,
                        },
                    },
                    {"command": "document.inspect", "params": {}},
                ]
            )
        )
        output = subprocess.run(
            [str(settings.cli), "script", str(script), "--export", str(source)],
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        document = json.loads(output.stdout)["results"][-1]
        spread, page = [(s, p) for s in document["spreads"] for p in s["pages"]][2]
        x, y = page["bounds"][:2]
        assert x != 0
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "frame.create",
                        "params": {
                            "spread": spread["index"],
                            "rect": [x + 36, y + 620, x + 576, y + 740],
                            "content": "text",
                            "text": "ADVERTISEMENT",
                        },
                    },
                    {
                        "command": "object.rename",
                        "params": {
                            "id": "$0.id",
                            "name": "advertisement",
                        },
                    },
                ]
            )
        )
        subprocess.run(
            [
                str(settings.cli),
                "script",
                str(script),
                "--in",
                str(source),
                "--export",
                str(target),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
        project, _, job_id = upload(client, "1면,2면,3면.idml", target.read_bytes())
        job = wait(client, job_id)
        assert job["data"]["status"] == "succeeded", job["data"].get("error")
        templates = client.get(f"/api/projects/{project}/resources?kind=template").json()["items"]
        template = next(t["data"] for t in templates if t["data"]["printed_page"] == 3)
        observed = template["observations"]["source_analysis"]
        tx, ty = observed["template_page_origin"]
        assert template["ad_slots"]["광고 1"] == {
            "x": tx + 36,
            "y": ty + 620,
            "width": 540,
            "height": 120,
        }
