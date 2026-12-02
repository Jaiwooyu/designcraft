"""Bounded PDF vision/revision loop using the existing planner and native editing engine."""

import re

from fastapi import HTTPException

from .editorial_engine import write_json
from .editorial_models import ClarificationRequest, Plan
from .model_provider import ProviderError
from .planning_context import provider_context
from .visual_review import VisualReview


def unresolved_preflight_errors(technical):
    """Do not report a completed review while other technical errors remain."""
    preflight = technical.get("preflight") or {}
    return [
        item
        for item in preflight.get("issues", [])
        if item.get("severity") == "error" and item.get("kind") != "overset"
    ]


def review_and_revise(service, resource_id, cancel):
    store = service.store

    def finish(status, *, error=None):
        with store.transaction() as db:
            current = store.get(db, resource_id, "edit-job")
            data = current["data"]
            cancelled = cancel.is_set() or data["status"] == "cancelling"
            data["status"] = "cancelled" if cancelled else "succeeded"
            if cancelled and data["attempts"][-1]["status"] in {"queued", "running"}:
                data["attempts"][-1]["status"] = "cancelled"
            data["auto_review"] = {
                "status": "cancelled" if cancelled else status,
                "attempt": len(data["attempts"]),
                "error": error,
            }
            store.update(db, current, data, event="automatic_review_" + status)

    try:
        with store.transaction() as db:
            resource = store.get(db, resource_id, "edit-job")
        if cancel.is_set():
            finish("cancelled")
            return
        attempt = resource["data"]["attempts"][-1]
        number = attempt["number"]
        names = [
            f["name"] for f in attempt["files"] if re.fullmatch(r"pdf-page-\d+\.png", f["name"])
        ]
        names.sort(key=lambda name: int(re.search(r"(\d+)\.png$", name)[1]))
        if not names:
            raise ProviderError(
                "렌더링된 PDF의 페이지 이미지가 없어 자동 검토를 진행할 수 없습니다."
            )
        # The recorded manifest proves these images belong to this exact completed attempt.
        images = [service.file(resource_id, name, number)[0] for name in names]
        context = provider_context(service, resource, attempt=number)
        if not service.planning_slot.acquire(timeout=10):
            raise ProviderError("다른 모델 작업이 진행 중이어서 자동 검토를 중단했습니다.")
        try:
            review = VisualReview.model_validate(service.planner.review(context, images))
        finally:
            service.planning_slot.release()
        if cancel.is_set():
            finish("cancelled")
            return
        work = service.work_path(resource, number)
        reviewed = review.model_dump(mode="json")
        reviewed["reviewer"] = getattr(service.planner, "name", "configured_model")
        reviewed["image_count"] = len(images)
        reviewed["pdf_sha256"] = next(
            (file["sha256"] for file in attempt["files"] if file["name"] == "layout.pdf"), None
        )
        write_json(work / "visual-review.json", reviewed)
        with store.transaction() as db:
            current = store.get(db, resource_id, "edit-job")
            if current["version"] != resource["version"]:
                raise ProviderError("검토 중 작업이 변경돼 자동 수정을 중단했습니다.")
            data = current["data"]
            data["attempts"][-1]["visual_review"] = reviewed
            data["attempts"][-1]["files"] = service.manifest(current, work)
            resource = store.update(db, current, data, event="pdf_vision_reviewed")
        technical = attempt.get("qa") or {}
        overset = technical.get("overset_stories", [])
        if not review.requires_changes and not overset:
            if unresolved_preflight_errors(technical):
                finish("failed", error="PDF는 생성됐지만 기술 검사 오류가 남아 확인이 필요합니다.")
            else:
                finish("complete")
            return
        budget = min(5, resource["data"]["snapshot"]["request"].get("max_auto_attempts", 3))
        if number >= budget:
            finish("limit_reached")
            return
        instructions = review.revision_instructions
        if overset:
            instructions += (
                "\n네이티브 검사에서 텍스트 넘침이 확인됐습니다. "
                "원문을 줄이지 말고 프레임과 흐름을 수정하세요."
            )
        with store.transaction() as db:
            current = store.get(db, resource_id, "edit-job")
            if current["version"] != resource["version"] or cancel.is_set():
                raise ProviderError("작업이 변경돼 자동 수정을 중단했습니다.")
            data = current["data"]
            data["auto_review"] = {"status": "revising", "attempt": number}
            resource = store.update(db, current, data, event="automatic_revision_planning")
        context = provider_context(service, resource, attempt=number)
        context["visual_review"] = reviewed
        context["revision_requests"] = [
            *context.get("revision_requests", []),
            {
                "request": instructions,
                "base_attempt": number,
                "origin": "pdf_vision",
            },
        ]
        if not service.planning_slot.acquire(timeout=10):
            raise ProviderError("다른 모델 작업이 진행 중이어서 자동 수정을 중단했습니다.")
        try:
            output = service.planner.plan(context)
        finally:
            service.planning_slot.release()
        if cancel.is_set():
            finish("cancelled")
            return
        if isinstance(output, ClarificationRequest):
            with store.transaction() as db:
                current = store.get(db, resource_id, "edit-job")
                if current["version"] != resource["version"]:
                    raise ProviderError("작업이 변경돼 자동 수정을 중단했습니다.")
                data = current["data"]
                data.update(
                    status="awaiting_input",
                    pending_questions=[q.model_dump() for q in output.questions],
                    base_attempt=number,
                )
                data["auto_review"] = {"status": "awaiting_input", "attempt": number}
                store.update(db, current, data, event="automatic_revision_questions")
            return
        plan = Plan.model_validate(output).model_copy(deep=True)
        snapshot = resource["data"]["snapshot"]
        selected = {
            (decision["article_id"], photo)
            for decision in snapshot["request"]["photos"]
            for photo in decision["asset_ids"]
        }
        empty_captions = {
            (article["id"], photo["asset_id"])
            for article in snapshot["articles"]
            for photo in article["data"]["photos"]
            if not photo["caption"] and (article["id"], photo["asset_id"]) in selected
        }
        for placement in plan.text:
            if placement.field != "caption":
                placement.photo_asset_id = None
        plan.text = [
            placement
            for placement in plan.text
            if not (
                placement.field == "caption"
                and placement.photo_asset_id is not None
                and (placement.article_id.hex, placement.photo_asset_id.hex) in empty_captions
            )
        ]
        with store.transaction() as db:
            current = store.get(db, resource_id, "edit-job")
            if current["version"] != resource["version"] or cancel.is_set():
                raise ProviderError("작업이 변경돼 자동 수정을 중단했습니다.")
            data = current["data"]
            service.validate_plan(data, plan)
            plan.expected_version = current["version"]
            data["base_attempt"] = number
            data["attempts"].append(
                {
                    "number": number + 1,
                    "status": "running",
                    "base_attempt": number,
                    "plan": plan.model_dump(mode="json"),
                    "files": [],
                    "error": None,
                    "review": None,
                    "origin": "provider",
                }
            )
            data["auto_review"] = {"status": "rendering", "attempt": number + 1}
            resource = store.update(db, current, data, event="automatic_revision_started")
        # execute reopens the previous successful IDML and retains every earlier attempt.
        service.execute(resource, cancel)
    except Exception as error:
        if isinstance(error, ProviderError):
            message = str(error)
        elif isinstance(error, HTTPException) and error.status_code == 422:
            message = "자동 수정 계획이 원고·사진 조건과 맞지 않아 중단했습니다. " + str(
                error.detail
            )
        else:
            message = "PDF 자동 검토·수정이 중단됐습니다. 생성된 결과는 보존했습니다."
        finish("failed", error=message[:2048])
