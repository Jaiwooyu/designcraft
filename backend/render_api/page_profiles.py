"""Bounded child process reusing the existing observation/profile builder; no policy inference."""

import re
import sys
from pathlib import Path

from .config import ROOT
from .editorial_engine import write_json


def build(report_path, label, source_id, sha, output):
    sys.path.insert(0, str(ROOT / "scripts"))
    from build_editorial_library import make_profiles, read_report

    report = read_report(report_path)
    if len(report["pages"]) > 64:
        raise ValueError("한 파일에서 최대 64면까지 준비할 수 있습니다.")
    # Strip issue prefixes only for interpreting the *page* label; issue is never a grouping key.
    stem = Path(label).stem
    explicit = re.search(r"(?:^|[_\s])((?:\d{1,3}면)(?:[,·\s]+\d{1,3}면)*)$", stem)
    short = re.fullmatch(r"\d{4,6}_(\d{1,3})", stem)
    relative = explicit[1] if explicit else short[1] if short else label
    profiles = make_profiles(
        report,
        {
            "document_id": source_id,
            "relative_path": relative,
            "issue": None,
            "sha256": sha,
        },
    )
    summaries = []
    observed = [set(v["number"] for v in p["page_identity"]["observed_folios"]) for p in profiles]
    for index, profile in enumerate(profiles):
        identity = profile["page_identity"]
        if (
            identity["status"] != "conflict"
            and profile["printed_page_number"] is None
            and len(observed[index]) == 1
        ):
            number = next(iter(observed[index]))
            if sum(number in values for values in observed) == 1:
                profile["printed_page_number"] = number
                profile["page_label"] = f"{number}면"
                profile["page_label_source"] = "observed_folio"
                profile["page_identity"] = {
                    **identity,
                    "page_number": number,
                    "status": "folio_candidate",
                    "method": "observed_folio",
                    "requires_review": True,
                }
        write_json(output / f"profile-{index + 1:03}.json", profile)
        observations = {
            key: profile[key]
            for key in (
                "width_pt",
                "height_pt",
                "margins",
                "column_guides",
                "element_counts",
                "quality",
            )
        }
        observations["formats"] = profile["formats"][:64]
        observations["advertising"] = profile["advertising"]
        parent_text = report["pages"][index].get("parent_text", [])
        if len(parent_text) > 512:
            raise ValueError("고정 부모 텍스트 프레임은 최대 512개까지 지원합니다.")
        # Only geometry crosses into the planner; fixed header copy stays local.
        observations["fixed_parent_text_bounds"] = [
            item["bounds_pt"] for item in parent_text if len(item.get("bounds_pt", [])) == 4
        ]
        summaries.append(
            {
                "page_index": index,
                "printed_page": profile["printed_page_number"],
                "identity": profile["page_identity"],
                "observations": observations,
            }
        )
    write_json(output / "page-profiles.json", summaries)


if __name__ == "__main__":
    build(Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4], Path(sys.argv[5]))
