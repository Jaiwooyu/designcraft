"""Durable analysis/edit queues and immutable job snapshots for a single API instance."""

import hashlib
import json
import logging
import math
import mimetypes
import shutil
import threading
from collections import Counter
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import HTTPException

from .editorial_engine import NativeEngine, digest, write_json
from .editorial_models import PolicyInput
from .editorial_store import Store
from .model_connections import ModelConnections
from .page_preparation import prepare, publish

LOGGER = logging.getLogger(__name__)
ACTIVE = {"queued", "running", "cancelling"}


def photo_placement_issues(snapshot, plan):
    expected = {
        (decision["article_id"], photo)
        for decision in snapshot["request"]["photos"]
        for photo in decision["asset_ids"]
    }
    actual = Counter((photo.article_id.hex, photo.asset_id.hex) for photo in plan.photos)
    return {
        "missing": sorted(expected - actual.keys()),
        "unexpected": sorted(actual.keys() - expected),
        "duplicate": sorted(pair for pair, count in actual.items() if count > 1),
    }


def payload(value):
    if hasattr(value, "model_dump"):
        value = value.model_dump()
    if isinstance(value, UUID):
        return value.hex
    if isinstance(value, dict):
        return {k: payload(v) for k, v in value.items()}
    if isinstance(value, list):
        return [payload(v) for v in value]
    return value


class EditorialService:
    def __init__(self, settings, engine=None, planner=None):
        self.settings = settings
        self.store = Store(settings.data_dir / "editorial", settings.max_resources)
        self.engine = engine or NativeEngine(settings)
        self.planner = planner
        self.model_connections = ModelConnections(settings.data_dir / "model-connection.json")
        self.planning_slot = threading.BoundedSemaphore(1)
        self.condition = threading.Condition()
        self.stopping = False
        self.active = {}
        self.threads = []

    def start(self):
        self.store.start()
        self.model_connections.load()
        if self.planner is None:
            self.planner = self.model_connections.planner()
        with self.store.transaction() as db:
            rows = db.execute(
                "SELECT * FROM resources WHERE kind IN ('analysis','edit-job')"
            ).fetchall()
            for row in rows:
                resource = self.store.decode(row)
                data = resource["data"]
                if data["status"] not in {"running", "cancelling"}:
                    continue
                attempts = data.get("attempts", [])
                if (
                    resource["kind"] == "edit-job"
                    and data["status"] == "running"
                    and attempts
                    and attempts[-1].get("status") == "succeeded"
                ):
                    # The PDF already exists: only its automatic review/revision was interrupted.
                    # Keep the completed attempt usable instead of relabelling it as a failure.
                    data["status"] = "succeeded"
                    data["error"] = None
                    data["auto_review"] = {
                        "status": "failed",
                        "attempt": attempts[-1]["number"],
                        "error": "서버 재시작으로 자동 검토가 중단됐습니다. "
                        "생성된 PDF를 확인하거나 다시 수정해주세요.",
                    }
                    self.store.update(db, resource, data, event="automatic_review_interrupted")
                    continue
                data["status"] = "failed"
                data["error"] = "API restarted during execution; submit a new attempt explicitly"
                if resource["kind"] == "edit-job" and data["attempts"]:
                    data["attempts"][-1].update(status="failed", error=data["error"])
                self.store.update(db, resource, data, event="interrupted")
        for i in range(self.settings.workers):
            thread = threading.Thread(target=self.worker, name=f"editorial-{i}", daemon=True)
            thread.start()
            self.threads.append(thread)

    def stop(self):
        with self.condition:
            self.stopping = True
            for event in self.active.values():
                event.set()
            self.condition.notify_all()
        for thread in self.threads:
            thread.join(timeout=10)
        if any(thread.is_alive() for thread in self.threads):
            raise RuntimeError("Editorial worker did not stop")

    def notify(self):
        with self.condition:
            self.condition.notify_all()

    def capacity(self, db):
        count = 0
        for row in db.execute("SELECT data FROM resources WHERE kind IN ('analysis','edit-job')"):
            if json.loads(row[0])["status"] in ACTIVE:
                count += 1
        if self.stopping or count >= self.settings.max_jobs:
            raise HTTPException(429, "Editorial queue capacity reached")

    def asset(self, db, asset_id, project, kinds=None):
        asset = self.store.get(db, asset_id, "asset", project)
        if kinds and asset["data"]["type"] not in kinds:
            raise HTTPException(422, "Asset has the wrong type for this operation")
        return asset

    def asset_path(self, asset):
        path = self.store.path("assets", asset["id"], asset["data"]["entry"])
        if not path.is_file() or digest(path) != asset["data"]["sha256"]:
            raise RuntimeError("Source asset is missing or changed since its snapshot")
        return path

    def project_fonts(self, db, project):
        rows = db.execute(
            "SELECT * FROM resources WHERE project=? AND kind='asset' ORDER BY created,id",
            (str(project).replace("-", ""),),
        ).fetchall()
        fonts = [
            self.store.decode(row) for row in rows if json.loads(row["data"])["type"] == "font"
        ]
        count = sum(len(a["data"].get("font_files", [])) or 1 for a in fonts)
        if count > 128:
            raise HTTPException(422, "Project-wide fonts exceed 128 files; remove unused fonts")
        return fonts

    def policy(self, db, project):
        items = self.store.list(db, project, "policy", 1, 0)["items"]
        if items:
            return items[0]
        text = ""
        path = self.settings.policy_path
        if path and path.is_file():
            with path.open("rb") as stream:
                data = stream.read(262_145)
            if len(data) > 262_144:
                raise HTTPException(422, "User policy exceeds 256 KiB")
            try:
                text = data.decode("utf-8-sig")
                PolicyInput(expected_version=0, text=text)
            except (UnicodeError, ValueError) as error:
                raise HTTPException(422, "Invalid user-authored policy file") from error
        return {
            "id": "",
            "version": 0,
            "data": {
                "text": text,
                "rules": [
                    s.strip()
                    for s in text.splitlines()
                    if s.strip() and not s.lstrip().startswith("#")
                ],
                "page_exceptions": {},
                "origin": "user_authored_file" if text else "no_user_policy",
                "sha256": hashlib.sha256(text.encode()).hexdigest(),
            },
        }

    def validate_plan(self, data, plan):
        snapshot = data["snapshot"]
        articles = {a["id"]: a["data"] for a in snapshot["articles"]}
        expected = {
            (key, field, None)
            for key, a in articles.items()
            for field in ("title", "subtitle", "body", "reporter")
            if a.get(field)
        }
        decisions = {p["article_id"]: set(p["asset_ids"]) for p in snapshot["request"]["photos"]}
        for key, a in articles.items():
            expected |= {
                (key, "caption", photo["asset_id"])
                for photo in a["photos"]
                if photo["asset_id"] in decisions[key] and photo["caption"]
            }
        actual = [
            (p.article_id.hex, p.field, p.photo_asset_id.hex if p.photo_asset_id else None)
            for p in plan.text
        ]
        counts = Counter(actual)
        missing = expected - counts.keys()
        unexpected = counts.keys() - expected
        duplicate = {item for item, count in counts.items() if count > 1}
        if missing or unexpected or duplicate:
            labels = {
                "title": "제목",
                "subtitle": "부제목",
                "body": "본문",
                "reporter": "기자명",
                "caption": "사진 설명",
            }

            def describe(items):
                ordered = sorted(items, key=lambda item: (item[0], item[1], item[2] or ""))
                shown = [
                    f"기사 {key[:8]} {labels[field]}" + (f" (사진 {photo[:8]})" if photo else "")
                    for key, field, photo in ordered[:10]
                ]
                if len(ordered) > 10:
                    shown.append(f"외 {len(ordered) - 10}개")
                return ", ".join(shown)

            problems = [
                f"{label}: {describe(items)}"
                for label, items in (("누락", missing), ("불필요", unexpected), ("중복", duplicate))
                if items
            ]
            raise HTTPException(
                422, "배치 계획에 원고 항목이 빠졌거나 중복됐습니다. " + "; ".join(problems)
            )
        photo_issues = photo_placement_issues(snapshot, plan)
        if any(photo_issues.values()):
            problems = []
            for key, label in (
                ("missing", "누락"),
                ("unexpected", "선택하지 않음"),
                ("duplicate", "중복"),
            ):
                pairs = photo_issues[key]
                if pairs:
                    detail = ", ".join(
                        f"기사 {article[:8]} 사진 {photo[:8]}" for article, photo in pairs[:10]
                    )
                    if len(pairs) > 10:
                        detail += f" 외 {len(pairs) - 10}개"
                    problems.append(f"{label}: {detail}")
            raise HTTPException(
                422, "선택한 사진과 배치 계획이 일치하지 않습니다. " + "; ".join(problems)
            )
        if len({p.field for p in plan.identity}) != len(plan.identity):
            raise HTTPException(422, "Duplicate publication identity placement")
        observations = (
            snapshot["template"]["data"].get("observations", {}).get("source_analysis", {})
        )
        identity_format = observations.get("identity_format")
        fields = {p.field for p in plan.identity}
        if identity_format == "ko-newspaper" and fields != {
            "issue",
            "printed_page",
            "section",
            "publication_date",
        }:
            raise HTTPException(422, "발행일, 호수, 면수와 면명을 모두 배치해주세요.")
        if identity_format == "ko-front" and fields != {"issue", "publication_date"}:
            raise HTTPException(422, "1면 머리말에는 발행일과 호수만 배치해주세요.")
        top = observations.get("article_top_pt")
        if (
            isinstance(top, (int, float))
            and not isinstance(top, bool)
            and (
                any(frame.y < top for placement in plan.text for frame in placement.frames)
                or any(photo.rect.y < top for photo in plan.photos)
            )
        ):
            raise HTTPException(422, f"기사와 사진은 머리말 아래 y={top:g}pt부터 배치해주세요.")
        regions = observations.get("fixed_regions", [])
        if not isinstance(regions, list) or len(regions) > 32:
            raise HTTPException(422, "템플릿의 고정 영역 정보가 올바르지 않습니다.")
        rectangles = (
            [frame.bounds() for placement in plan.text for frame in placement.frames]
            + [photo.rect.bounds() for photo in plan.photos]
            + [identity.rect.bounds() for identity in plan.identity]
            + [separator.rect.bounds() for separator in plan.separators]
        )
        for region in regions:
            if (
                not isinstance(region, list)
                or len(region) != 4
                or any(
                    not isinstance(value, (int, float))
                    or isinstance(value, bool)
                    or not math.isfinite(value)
                    for value in region
                )
            ):
                raise HTTPException(422, "템플릿의 고정 영역 정보가 올바르지 않습니다.")
            if any(
                min(bounds[2], region[2]) > max(bounds[0], region[0])
                and min(bounds[3], region[3]) > max(bounds[1], region[1])
                for bounds in rectangles
            ):
                raise HTTPException(
                    422, "배치가 템플릿의 고정 영역과 겹칩니다. 해당 공간을 비워주세요."
                )

    def submit_plan(self, db, resource, plan, *, origin="manual"):
        data = resource["data"]
        if data["status"] != "awaiting_plan" or len(data["attempts"]) >= 5:
            raise HTTPException(
                409, "Job is not awaiting a plan or its five attempts are exhausted"
            )
        self.validate_plan(data, plan)
        self.capacity(db)
        data["attempts"].append(
            {
                "number": len(data["attempts"]) + 1,
                "status": "queued",
                "base_attempt": data.get("base_attempt"),
                "plan": payload(plan),
                "files": [],
                "error": None,
                "review": None,
                "origin": origin,
            }
        )
        data["status"] = "queued"
        data["auto_review"] = (
            {"status": "rendering", "attempt": len(data["attempts"])}
            if origin == "provider"
            and data["snapshot"]["request"].get("auto_review", True)
            and callable(getattr(self.planner, "review", None))
            else None
        )
        result = self.store.update(db, resource, data, plan.expected_version, "plan_submitted")
        return result

    def claim(self):
        with self.store.transaction() as db:
            for row in db.execute(
                "SELECT * FROM resources WHERE kind IN ('analysis','edit-job') ORDER BY created"
            ):
                resource = self.store.decode(row)
                data = resource["data"]
                if data["status"] != "queued":
                    continue
                data["status"] = "running"
                if resource["kind"] == "edit-job":
                    data["attempts"][-1]["status"] = "running"
                resource = self.store.update(db, resource, data, event="started")
                event = threading.Event()
                self.active[resource["id"]] = event
                return resource, event
        return None

    def work_path(self, resource, attempt=None):
        parts = ["work", resource["id"]]
        if attempt:
            parts.append(f"attempt-{attempt:03}")
        return self.store.path(*parts)

    def manifest(self, resource, work):
        files = []
        total = 0
        for path in sorted(work.iterdir()):
            if path.is_symlink() or not path.is_file():
                continue
            total += path.stat().st_size
            if (
                total > self.settings.max_output_bytes
                or len(files) >= self.settings.max_output_files
            ):
                raise RuntimeError("Output file quota exceeded")
            url = f"/api/resources/{resource['id']}/files/{path.name}"
            if resource["kind"] == "edit-job":
                url += f"?attempt={len(resource['data']['attempts'])}"
            files.append(
                {
                    "name": path.name,
                    "size": path.stat().st_size,
                    "sha256": digest(path),
                    "download_url": url,
                }
            )
        return files

    def worker(self):
        while True:
            with self.condition:
                while not self.stopping:
                    claimed = self.claim()
                    if claimed:
                        break
                    self.condition.wait()
                else:
                    return
            resource, event = claimed
            try:
                self.execute(resource, event)
            except Exception:
                LOGGER.exception("Unexpected editorial worker failure")
                with self.store.transaction() as db:
                    current = self.store.get(db, resource["id"])
                    data = current["data"]
                    data.update(status="failed", error="Internal worker failure")
                    self.store.update(db, current, data, event="failed")
            finally:
                with self.condition:
                    self.active.pop(resource["id"], None)

    def execute(self, resource, cancel):
        data = resource["data"]
        attempt = data["attempts"][-1] if resource["kind"] == "edit-job" else None
        work = self.work_path(resource, attempt["number"] if attempt else None)
        work.mkdir(parents=True, exist_ok=True)
        records, error, result = [], None, None
        try:
            if attempt:
                if attempt["base_attempt"]:
                    base = data["attempts"][attempt["base_attempt"] - 1]
                    input_path = self.work_path(resource, base["number"]) / "layout.idml"
                else:
                    input_path = self.asset_path(data["snapshot"]["template_asset"])
                result = self.engine.edit(
                    {**data, "job_id": resource["id"]},
                    {**attempt, "input_path": str(input_path)},
                    self.asset_path,
                    work,
                    cancel,
                    records,
                )
            elif data["snapshot"].get("prepare_pages"):
                result = prepare(
                    self.engine, data["snapshot"], self.asset_path, work, cancel, records
                )
                write_json(work / "result.json", result)
            else:
                result = self.engine.analyze(
                    data["snapshot"], self.asset_path, work, cancel, records
                )
                write_json(work / "result.json", result)
        except Exception as exception:
            error = str(exception)[:4096]
        finally:
            write_json(work / "execution.json", records)
            (work / "log.md").write_text(
                "# Execution record\n\n"
                + json.dumps(records, ensure_ascii=False, indent=2)
                + f"\n\nResult: {error or 'succeeded'}\n"
                + "Human PDF approval: not performed by worker. "
                "AI observations are recorded separately.\n",
                encoding="utf-8",
            )
        status = "cancelled" if cancel.is_set() else "failed" if error else "succeeded"
        automatic = bool(
            attempt
            and attempt.get("origin") == "provider"
            and data["snapshot"]["request"].get("auto_review", True)
            and callable(getattr(self.planner, "review", None))
        )
        staged = []
        try:
            files = self.manifest(resource, work)
            with self.store.transaction() as db:
                current = self.store.get(db, resource["id"])
                data = current["data"]
                if data["status"] == "cancelling" or cancel.is_set():
                    status = "cancelled"
                if status == "succeeded" and data["snapshot"].get("prepare_pages"):
                    result = publish(self, db, current, result, staged)
                data.update(
                    status="running" if automatic and status == "succeeded" else status, error=error
                )
                if attempt:
                    data["attempts"][-1].update(status=status, error=error, qa=result, files=files)
                    if automatic and status == "succeeded":
                        data["auto_review"] = {"status": "reviewing", "attempt": attempt["number"]}
                    elif automatic:
                        data["auto_review"] = {
                            "status": "cancelled" if status == "cancelled" else "failed",
                            "attempt": attempt["number"],
                            "error": error,
                        }
                else:
                    data.update(result=result, files=files)
                self.store.update(db, current, data, event=status)
            if automatic and status == "succeeded":
                from .iterative_editing import review_and_revise

                review_and_revise(self, resource["id"], cancel)
        except Exception as exception:
            for directory in staged:
                if directory.parent == self.store.path("assets"):
                    shutil.rmtree(directory)
            with self.store.transaction() as db:
                current = self.store.get(db, resource["id"])
                data = current["data"]
                data.update(status="failed", error=str(exception)[:4096])
                if attempt:
                    data["attempts"][-1].update(status="failed", error=data["error"])
                self.store.update(db, current, data, event="failed")

    def cancel(self, resource_id):
        # Same lock order as claiming: condition then SQLite transaction.
        with self.condition, self.store.transaction() as db:
            resource = self.store.get(db, resource_id)
            if resource["kind"] not in {"analysis", "edit-job"}:
                raise HTTPException(409, "Only jobs can be cancelled")
            data = resource["data"]
            if data["status"] in {
                "queued",
                "awaiting_plan",
                "awaiting_input",
                "running",
                "cancelling",
            }:
                data["status"] = "cancelling" if resource["id"] in self.active else "cancelled"
                if resource["id"] in self.active:
                    self.active[resource["id"]].set()
                elif (
                    resource["kind"] == "edit-job"
                    and data["attempts"]
                    and data["attempts"][-1]["status"] == "queued"
                ):
                    data["attempts"][-1]["status"] = "cancelled"
                resource = self.store.update(db, resource, data, event="cancel_requested")
            return resource

    def file(self, resource_id, filename, attempt=None):
        with self.store.transaction() as db:
            resource = self.store.get(db, resource_id)
        data = resource["data"]
        if resource["kind"] == "edit-job":
            number = attempt or data.get("accepted_attempt") or len(data["attempts"])
            if not 1 <= number <= len(data["attempts"]):
                raise HTTPException(404, "Attempt not found")
            files = data["attempts"][number - 1]["files"]
            work = self.work_path(resource, number)
        elif resource["kind"] == "analysis":
            files, work = data["files"], self.work_path(resource)
        else:
            raise HTTPException(404, "No job files")
        entry = next((f for f in files if f["name"] == filename), None)
        if not entry:
            raise HTTPException(404, "Output file not found")
        path = work / filename
        if not path.is_file() or path.is_symlink() or digest(path) != entry["sha256"]:
            raise HTTPException(409, "Output file is missing or changed")
        return path, mimetypes.guess_type(filename)[0] or "application/octet-stream"

    def publish(self, resource, attempt, acceptance):
        work = self.work_path(resource, attempt["number"])
        directory = self.final_path(resource["id"]).parent
        directory.mkdir(parents=True, exist_ok=True)
        output = directory / "final.zip"
        temporary = directory / "final.zip.tmp"
        with ZipFile(temporary, "w", ZIP_DEFLATED) as archive:
            for entry in attempt["files"]:
                name = entry["name"]
                if name in {
                    "layout.idml",
                    "layout.pdf",
                    "layout.png",
                    "qa.json",
                    "preflight.json",
                    "log.md",
                    "visual-review.json",
                } or name.startswith("pdf-page-"):
                    path = work / name
                    if not path.is_file() or path.is_symlink() or digest(path) != entry["sha256"]:
                        raise HTTPException(409, "Output changed before publication")
                    archive.write(path, name)
            archive.writestr("review.json", json.dumps(attempt["review"], ensure_ascii=False))
            archive.writestr(
                "snapshot.json", json.dumps(resource["data"]["snapshot"], ensure_ascii=False)
            )
            archive.writestr(
                "manifest.json",
                json.dumps(
                    {
                        "job_id": resource["id"],
                        "accepted_attempt": attempt["number"],
                        "total_attempts": len(resource["data"]["attempts"]),
                        "attempts": [
                            {"number": a["number"], "status": a["status"], "error": a.get("error")}
                            for a in resource["data"]["attempts"]
                        ],
                        "acceptance": acceptance,
                    },
                    ensure_ascii=False,
                ),
            )
            review = attempt["review"]
            remaining = [item for item in review["items"] if item["verdict"] != "pass"]
            summary = [
                "# 편집 검수 기록",
                "",
                f"- 전체 시도: {len(resource['data']['attempts'])}회",
                f"- 채택한 시도: {attempt['number']}",
                f"- PDF 직접 확인 기록: {review['pdf_visually_reviewed']}",
                f"- 채택 이유: {acceptance.get('reason') or '사용자가 검토한 결과를 선택함'}",
                "",
                "## 기술 검사",
                "",
                "기술 검사 수치와 편집 품질 판정은 별도입니다. "
                "자세한 결과는 qa.json과 preflight.json을 확인하세요.",
                "",
                "## 남은 문제·미측정",
                "",
            ]
            summary += [
                f"- {item['key']}: {item['verdict']} — {item['evidence']}" for item in remaining
            ]
            if not remaining:
                summary.append(
                    "수동 검수에서 미해결로 기록한 항목이 없습니다. "
                    "기술 경고는 qa.json을 확인하세요."
                )
            summary += ["", "## 검수 메모", "", review.get("notes") or "별도 메모 없음", ""]
            archive.writestr("검수결과.md", "\n".join(summary))
        temporary.replace(output)
        return {
            "sha256": digest(output),
            "size": output.stat().st_size,
            "download_url": f"/api/edit-jobs/{resource['id']}/final",
        }

    def final_path(self, resource_id):
        key = UUID(str(resource_id)).hex
        root = self.settings.final_dir or self.store.path("finals")
        path = (root / key / "final.zip").resolve()
        if not path.is_relative_to(root.resolve()):
            raise ValueError("Final path escapes configured storage")
        return path
