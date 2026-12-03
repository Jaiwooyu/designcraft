"""The HTTP path preserves the same source typography/frame controls as the native CLI."""

import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from test_editorial import native, result, setup_job, wait  # noqa: F401

from render_api.config import Settings
from render_api.editorial_engine import NativeEngine
from render_api.editorial_models import Style
from render_api.planning_context import provider_context


def test_native_backend_preserves_named_styles_and_column_geometry(native):  # noqa: F811
    with native() as (client, blank, settings):
        source = settings.data_dir.parent / "source.idml"
        source.write_bytes(blank)
        target = source.with_name("styled.idml")
        script = source.with_suffix(".json")
        script.write_text(
            json.dumps(
                [
                    {
                        "command": "style.paragraph.create",
                        "params": {
                            "name": "Source body",
                            "chars": {
                                "fontFamily": "Source Sans 3 (OTF)",
                                "fontStyle": "Regular",
                                "size": 13,
                                "leading": {"kind": "points", "value": 18},
                            },
                        },
                    },
                    {
                        "command": "style.character.create",
                        "params": {
                            "name": "Source emphasis",
                            "chars": {"fontStyle": "Bold"},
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
        ctx = setup_job(client, target.read_bytes(), with_photo=False)
        body = next(p for p in ctx["plan"]["text"] if p["field"] == "body")
        body["style"] = {
            "paragraph_style": "Source body",
            "character_style": "Source emphasis",
            "alignment": "leftJustified",
            "tracking": -5,
            "korean_char_breaks": True,
            "word_space_min": 0.85,
            "word_space_desired": 1,
            "word_space_max": 1.15,
        }
        body["frame_options"] = {"columns": 2, "gutter": 18, "balance_columns": True}
        key = ctx["job"]["id"]
        result(client.post(f"/api/edit-jobs/{key}/plan", json=ctx["plan"]), 202)
        job = wait(client, key)
        assert job["data"]["status"] == "succeeded", job["data"].get("error")
        files = job["data"]["attempts"][0]["files"]
        report = client.get(
            next(f["download_url"] for f in files if f["name"] == "analysis.json")
        ).json()
        spans = [
            span
            for story in report["stories"]
            for span in story["spans"]
            if span["paragraph_style"] == "Source body"
        ]
        assert spans and all(span["character_style"] == "Source emphasis" for span in spans)
        for span in spans:
            assert span["format"]["font_size_pt"] == 13
            assert span["format"]["leading"] == {"kind": "points", "value": 18.0}
            assert span["format"]["font_style"] == "Bold"
            assert span["format"]["tracking_per_thousand_em"] == -5
        elements = [e for p in report["pages"] for e in p["elements"]]
        assert any(e.get("text_columns") == 2 and e.get("text_gutter_pt") == 18 for e in elements)
        assert job["data"]["attempts"][0]["qa"]["source_text_preserved"]


def test_model_context_uses_job_fonts_and_selected_revision_feedback(tmp_path, monkeypatch):
    used_fonts = []
    photo = tmp_path / "photo.png"
    photo.write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x03\x20\x00\x00\x01\x90")
    monkeypatch.setattr(
        NativeEngine, "with_fonts", lambda self, fonts, *args: used_fonts.extend(fonts) or self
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
                            "kind": "group",
                            "bounds": [0, 0, 300, 300],
                            "children": [
                                {
                                    "kind": "text",
                                    "bounds": [20, 20, 200, 100],
                                    "textFrame": {"columns": 2},
                                    "name": "editorial-api:job:1",
                                    "text": "private source copy",
                                }
                            ],
                        }
                    ],
                }
            ]
        },
    )
    monkeypatch.setattr(NativeEngine, "typography", lambda *args: {"paragraph_styles": ["Body"]})
    service = SimpleNamespace(
        settings=Settings(renderer=Path("unused"), data_dir=tmp_path),
        store=SimpleNamespace(path=lambda *parts: tmp_path.joinpath(*parts)),
        work_path=lambda *args: tmp_path / "attempt-001",
        asset_path=lambda asset: photo if asset.get("id") == "photo1" else tmp_path / "source.idml",
    )
    resource = {
        "id": "job",
        "version": 4,
        "data": {
            "snapshot": {
                "template": {
                    "data": {
                        "page_index": 0,
                        "replaceable_names": [],
                        "ad_slots": {},
                        "guide": "",
                        "observations": {
                            "source_analysis": {
                                "fixed_parent_text_bounds": [[10, 20, 50, 30]],
                                "template_page_origin": [100, 0],
                            }
                        },
                    }
                },
                "template_asset": {},
                "request": {"ads": {}, "photos": [{"asset_ids": ["photo1"]}]},
                "assets": {"photo1": {"id": "photo1"}},
                "articles": [],
                "fonts": [{"id": "selected-font"}],
                "policy": {},
            },
            "base_attempt": 1,
            "attempts": [
                {"plan": {"rationale": "selected base"}, "qa": {"overset_stories": [7]}},
                {"plan": {"rationale": "unselected"}, "qa": {"overset_stories": [99]}},
            ],
        },
    }
    context = provider_context(service, resource)
    assert used_fonts == [{"id": "selected-font"}]
    assert context["previous_plan"]["rationale"] == "selected base"
    assert context["render_feedback"]["overset_stories"] == [7]
    assert context["geometry"]["objects"][1]["textFrame"]["columns"] == 2
    assert context["geometry"]["photo_assets"][0]["aspect_ratio"] == 2
    assert context["geometry"]["objects"][2] == {
        "bounds": [110, 20, 150, 30],
        "kind": "fixed_parent_text",
        "replaceable": False,
    }
    assert "private source copy" not in json.dumps(context)


def test_overset_feedback_identifies_fields_and_preserves_ambiguous_matches():
    from render_api.editorial_engine import overset_details

    info = [{"id": 5, "overset": True}, {"id": 6, "overset": False}]
    stories = [{"text": "same text"}, {"text": "other"}]
    articles = {
        "a": {"body": "same text", "photos": []},
        "b": {"title": "same text", "photos": []},
    }
    managed = [{"story": 5, "bounds": [1, 2, 3, 4]}]
    assert overset_details(info, stories, articles, managed) == [
        {
            "story_id": 5,
            "source_fields": [
                {"article_id": "a", "field": "body"},
                {"article_id": "b", "field": "title"},
            ],
            "scope": "managed",
            "frames": [[1, 2, 3, 4]],
        }
    ]


def test_native_word_spacing_limits_reject_reversed_range():
    with pytest.raises(ValidationError):
        Style(word_space_min=1.2, word_space_max=0.8)
