"""Atomic ZIP import into the existing article/photo library."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from .config import ROOT
from .editorial_engine import digest
from .editorial_models import ArticleImportResult, ArticleInput
from .editorial_service import payload
from .uploads import CHUNK, InvalidPackage


def parse_package(path, destination, settings):
    args = [
        sys.executable,
        "-m",
        "render_api.article_import",
        str(path),
        str(destination),
        "--bytes",
        str(settings.max_unpacked_bytes),
        "--file-bytes",
        str(settings.max_unpacked_file_bytes),
        "--entries",
        str(settings.max_archive_entries),
    ]
    try:
        process = subprocess.run(
            args,
            cwd=Path(__file__).resolve().parents[1],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=60,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            env={
                **os.environ,
                "PYTHONIOENCODING": "utf-8",
                "PYTHONPYCACHEPREFIX": str(ROOT / "tmp/pycache"),
            },
        )
    except subprocess.TimeoutExpired as error:
        raise InvalidPackage(
            "원고 ZIP 처리 시간이 초과됐습니다. 파일을 나누어 올려주세요."
        ) from error
    if process.returncode:
        try:
            message = json.loads(process.stdout.decode("utf-8"))["error"]
        except (ValueError, KeyError):
            message = "원고 ZIP을 읽지 못했습니다. 지원 형식과 파일 손상 여부를 확인해주세요."
        raise InvalidPackage(message)
    return json.loads((destination.parent / "import-plan.json").read_text(encoding="utf-8"))


def save_article_package(
    store,
    project_id,
    filename,
    directory,
    directories,
    plan,
    *,
    nas_sources=None,
    nas_photos=None,
):
    key = directory.name
    path = directory / "upload.zip"
    size = path.stat().st_size
    sha256 = digest(path)
    photos = {}
    photo_data = []
    for entry in plan["photos"]:
        photo_id = uuid4().hex
        source = directory / "package" / entry
        target_dir = store.path("assets", photo_id)
        target_dir.mkdir()
        directories.append(target_dir)
        target = target_dir / ("photo" + source.suffix.lower())
        shutil.copyfile(source, target)
        photos[entry] = photo_id
        photo_data.append(
            (
                photo_id,
                {
                    "type": "photo",
                    "original_name": source.name,
                    "entry": target.name,
                    "size": target.stat().st_size,
                    "sha256": digest(target),
                    "source_package_id": key,
                    "source_path": entry,
                },
            )
        )
    articles = []
    with store.transaction() as db:
        store.get(db, project_id, "project")
        package = store.create(
            db,
            project_id,
            "asset",
            {
                "type": "article-package",
                "original_name": Path(filename).name[:256],
                "entry": path.name,
                "size": size,
                "sha256": sha256,
            },
            key,
        )
        for photo_id, data in photo_data:
            store.create(db, project_id, "asset", data, photo_id)
        for article in plan["articles"]:
            issue, source_path, reporter, title, existing_id = (
                nas_sources[article["path"]]
                if nas_sources is not None
                else (None, None, "", article["title"], None)
            )
            body = ArticleInput(
                nas_issue=issue,
                title=article["title"] if article.get("inferred") else title,
                subtitle=article.get("subtitle", ""),
                body=article["body"],
                reporter=article.get("reporter", "") or reporter,
                photos=[
                    {
                        "asset_id": photos[p],
                        "caption": article.get("captions", {}).get(p, ""),
                    }
                    for p in article["photos"]
                ],
            )
            if existing_id is not None:
                existing = store.get(db, existing_id, "article", project_id)
                existing_data = existing["data"]
                new_photos = payload(body)["photos"]
                if len(existing_data["photos"]) + len(new_photos) > 32:
                    raise InvalidPackage("원고의 사진 첨부 한도(32장)를 초과했습니다.")
                existing_data["photos"] += [{**photo, "caption": ""} for photo in new_photos]
                store.update(db, existing, existing_data)
                registered_id = existing_id
            else:
                created = store.create(db, project_id, "article", payload(body))
                registered_id = created["id"]
                articles.append(
                    {
                        "id": registered_id,
                        "title": body.title,
                        "source_path": article["path"],
                        "photo_count": len(body.photos),
                    }
                )
            if source_path is not None and existing_id is None:
                db.execute(
                    "INSERT INTO nas_article_sources VALUES (?,?,?)",
                    (project_id.hex, source_path, created["id"]),
                )
            if nas_photos is not None:
                db.executemany(
                    "INSERT INTO nas_article_photos VALUES (?,?,?)",
                    (
                        (project_id.hex, nas_photos[entry], registered_id)
                        for entry in article["photos"]
                    ),
                )
    return {
        "package": package,
        "articles": articles,
        "photo_count": len(photos),
        "warnings": plan["warnings"],
    }


def register_article_import(router, service):
    store = service.store

    @router.post(
        "/projects/{project_id}/article-packages",
        response_model=ArticleImportResult,
        status_code=201,
    )
    async def import_articles(project_id: UUID, file: Annotated[UploadFile, File()]):
        if Path(file.filename or "").suffix.lower() != ".zip":
            raise HTTPException(415, "기사·사진 폴더를 ZIP으로 압축해 올려주세요")
        with store.transaction() as db:
            store.get(db, project_id, "project")
        key = uuid4().hex
        directory = store.path("assets", key)
        directory.mkdir(parents=True)
        path = directory / "upload.zip"
        directories = [directory]
        committed = False
        try:
            size = 0
            with path.open("xb") as stream:
                while chunk := await file.read(CHUNK):
                    size += len(chunk)
                    if size > service.settings.max_upload_bytes:
                        raise HTTPException(413, "Asset exceeds upload limit")
                    await run_in_threadpool(stream.write, chunk)
            if not size:
                raise HTTPException(400, "Empty file")
            try:
                plan = await run_in_threadpool(
                    parse_package, path, directory / "package", service.settings
                )
            except (InvalidPackage, ValueError, OSError) as error:
                raise HTTPException(400, str(error)) from error

            result = await run_in_threadpool(
                save_article_package, store, project_id, file.filename, directory, directories, plan
            )
            committed = True
            return result
        finally:
            await file.close()
            if not committed:
                for owned in reversed(directories):
                    if owned.resolve().parent == store.path("assets"):
                        await run_in_threadpool(shutil.rmtree, owned)
