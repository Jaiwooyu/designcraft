"""Fetch recent Synology issues into the existing article package importer."""

import json
import re
import shutil
import sqlite3
import unicodedata
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import PurePosixPath
from tempfile import TemporaryFile
from uuid import uuid4
from zipfile import ZipFile

from pydantic import BaseModel

from .article_import import MANUSCRIPTS, MAX_DOCUMENT, PHOTOS
from .article_routes import parse_package, save_article_package
from .config import MIB
from .photo_nas import ARTICLE_ROOT, PHOTO_ROOT, NasDeadlineError, NasError, NasLimitError
from .uploads import InvalidPackage, ignored_member, safe_parts

ISSUE_FOLDER = re.compile(r"(?:제\s*)?(\d{1,5})(?:\s*호(?:[\s_(-].*)?)?")
PAGE_SIZE = 100


class NasIssueResult(BaseModel):
    issue: int
    articles: int = 0
    photos: int = 0
    skipped_articles: int = 0
    unmatched_photos: int = 0
    skipped_files: int = 0
    warnings: list[str]
    error: str | None = None


class NasImportResult(BaseModel):
    issues: list[NasIssueResult]


def entries(nas, folder, limit):
    offset = 0
    while offset < limit:
        page, next_offset = nas.list_directory(folder, offset, min(PAGE_SIZE, limit - offset))
        yield from page
        if next_offset is None:
            return
        offset = next_offset
    raise NasLimitError(f"NAS 폴더가 목록 처리 한도를 초과했습니다. {folder}")


def issue_folders(nas, root):
    issues = {}
    for name, directory in entries(nas, root, 10_000):
        match = ISSUE_FOLDER.fullmatch(unicodedata.normalize("NFKC", name).strip())
        if directory and match and (number := int(match[1])):
            issues.setdefault(number, set()).add(name)
    return issues


def issue_files(nas, root, folder, suffixes, limit):
    queue = [(root, (folder,))]
    results = []
    count = 0
    for parent, parts in queue:
        for name, directory in entries(nas, f"{parent}/{'/'.join(parts)}", limit):
            count += 1
            if count > limit:
                raise NasLimitError("호수 폴더가 파일 수 한도를 초과했습니다.")
            relative = (*parts, name)
            if ignored_member(relative) or name.startswith(("~$", ".")):
                continue
            if directory:
                if len(relative) > 8:
                    raise NasLimitError("호수 폴더에 너무 깊은 하위 경로가 있습니다.")
                queue.append((root, relative))
            elif PurePosixPath(name).suffix.lower() in suffixes:
                safe_parts(name)
                results.append(PurePosixPath(*relative))
    return sorted(set(results))


def split_name(text):
    first, separator, topic = text.partition("_")
    quotes = " '\u0022‘’“”"
    first, topic = first.strip(quotes), topic.strip(quotes)
    return (first, topic) if separator and first and topic else ("", text)


def name_parts(path):
    return split_name(path.stem)


def name_key(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return "".join(c for c in text if c.isalnum())


def photo_topic(text):
    text = re.sub(r"^\s*(?:\[(?:대표|사진)\s*\d*\]\s*)+", "", text)
    decoration = (
        r"\s*(?:\((?:대표\s*\d*|\d+(?:\.\s+[^()]*)?)\)"
        r"|[ _-]*사진\s*\d*|[ _-]+\d+)$"
    )
    previous = None
    while previous != text:
        previous, text = text, re.sub(decoration, "", text)
    return text


def topic_tokens(text):
    return frozenset(name_key(word) for word in re.findall(r"[^\W_]+", text))


@dataclass(frozen=True)
class Candidate:
    path: PurePosixPath
    reporter: str
    subjects: tuple[str, ...]
    tokens: frozenset[str]


def candidate(path, title=""):
    reporter, subject = name_parts(path)
    return Candidate(
        path,
        name_key(reporter),
        tuple(dict.fromkeys(filter(None, (name_key(subject), name_key(title))))),
        topic_tokens(subject) | topic_tokens(title),
    )


def match_hint(text, candidates, *, folder=False, inherited_reporter=""):
    reporter, topic = split_name(text)
    reporter = name_key(reporter) or inherited_reporter
    exact = name_key(topic)
    cleaned = name_key(photo_topic(topic))
    numbered = re.sub(r"(?<=[^\W\d_])\d+$", "", cleaned) if reporter else cleaned
    variants = tuple(dict.fromkeys(filter(None, (cleaned, numbered))))
    if not variants:
        return None
    scores = []
    for item in candidates:
        if reporter and item.reporter and reporter != item.reporter:
            continue
        same_reporter = bool(reporter and reporter == item.reporter)
        if exact in item.subjects:
            score = 1.00 if same_reporter else 0.99
        elif cleaned in item.subjects or (numbered != cleaned and numbered in item.subjects):
            score = 0.99 if same_reporter else 0.98
        elif same_reporter and any(
            (len(term) >= (2 if folder else 3) and term in item.tokens)
            or (len(term) >= 5 and any(term in subject for subject in item.subjects))
            for term in variants
        ):
            score = 0.90
        elif same_reporter and len(cleaned) >= 4:
            similarity = max(
                (
                    SequenceMatcher(None, cleaned, subject, autojunk=False).ratio()
                    for subject in item.subjects
                    if len(subject) >= 4
                ),
                default=0,
            )
            score = 0.80 + (similarity - 0.80) * 0.4 if similarity >= 0.80 else 0
        else:
            score = 0
        if score:
            scores.append((score, item.path))
    scores.sort(reverse=True)
    if not scores:
        return None
    score, path = scores[0]
    if len(scores) > 1 and score - scores[1][0] < (0.07 if score >= 0.90 else 0.035):
        return None
    return score, path


def photo_owner(photo, candidates):
    folders = photo.parts[1:-1]
    folder_reporter = next(
        (name_key(author) for part in reversed(folders) if (author := split_name(part)[0])),
        "",
    )
    file_reporter = name_key(name_parts(photo)[0])
    if file_reporter and folder_reporter and file_reporter != folder_reporter:
        return None
    filename = match_hint(photo.stem, candidates, inherited_reporter=folder_reporter)
    for part in reversed(folders):
        folder = match_hint(part, candidates, folder=True, inherited_reporter=folder_reporter)
        if folder is None:
            continue
        if filename and filename[1] != folder[1] and filename[0] >= 0.90:
            return None
        return folder[1]
    return filename[1] if filename else None


def import_issue(service, project_id, nas, issue, folders, photo_folders, result):
    settings = service.settings
    store = service.store
    if not folders:
        raise NasError("이 호수의 기사 폴더를 찾지 못했습니다.")
    if len(folders) != 1 or len(photo_folders) > 1:
        raise NasError("같은 호수의 폴더가 여러 개 있습니다. 폴더 이름을 확인해주세요.")
    limit = settings.max_archive_entries
    manuscripts = issue_files(nas, ARTICLE_ROOT, next(iter(folders)), MANUSCRIPTS, limit)
    if not manuscripts:
        raise NasError("이 호수에 지원되는 기사 원고가 없습니다.")
    with store.transaction() as db:
        known = {
            row["path"]: (row["id"], json.loads(row["data"]))
            for row in db.execute(
                "SELECT sources.path, resources.id, resources.data "
                "FROM nas_article_sources AS sources "
                "JOIN resources ON resources.id=sources.article "
                "WHERE sources.project=?",
                (project_id.hex,),
            )
        }
        known_photos = {
            row["path"]
            for row in db.execute(
                "SELECT path FROM nas_article_photos WHERE project=?", (project_id.hex,)
            )
        }
    result.skipped_articles = sum(item.as_posix() in known for item in manuscripts)

    photos = (
        issue_files(nas, PHOTO_ROOT, next(iter(photo_folders)), PHOTOS, limit)
        if photo_folders
        else []
    )
    if not photo_folders:
        result.warnings.append("이 호수의 사진 폴더를 찾지 못했습니다.")
    candidates = [
        candidate(item, known.get(item.as_posix(), (None, {}))[1].get("title", ""))
        for item in manuscripts
    ]
    matches = {item: [] for item in manuscripts}
    for photo in photos:
        if photo.as_posix() in known_photos:
            continue
        item = photo_owner(photo, candidates)
        if item is None:
            result.unmatched_photos += 1
            if result.unmatched_photos <= 30:
                result.warnings.append(f"연결할 원고를 찾지 못한 사진 · {photo.as_posix()}")
            continue
        _, existing = known.get(item.as_posix(), (None, {}))
        if len(existing.get("photos", [])) + len(matches[item]) >= 32:
            skip_file(result, photo, "원고의 사진 첨부 한도(32장)를 초과했습니다.")
            continue
        matches[item].append(photo)

    for manuscript in manuscripts:
        article_id, _ = known.get(manuscript.as_posix(), (None, {}))
        if article_id is not None and not matches[manuscript]:
            continue
        try:
            import_article(
                service, project_id, nas, issue, manuscript, article_id, matches[manuscript], result
            )
        except NasDeadlineError:
            raise
        except (NasError, InvalidPackage) as error:
            skip_file(result, manuscript, str(error))
            for photo in matches[manuscript]:
                skip_file(result, photo, "연결할 원고의 가져오기가 끝나지 않았습니다.")


def skip_file(result, item, reason):
    result.skipped_files += 1
    if result.skipped_files <= 30:
        result.warnings.append(f"{item.as_posix()} · {reason}")


def import_article(service, project_id, nas, issue, manuscript, article_id, photos, result):
    store, settings = service.store, service.settings
    directory = store.path("assets", uuid4().hex)
    directory.mkdir(parents=True)
    owned = [directory]
    committed = False
    try:
        path = directory / "upload.zip"
        photo_sources = {}
        total = 0
        archive_limit = min(settings.max_upload_bytes, settings.max_unpacked_bytes, 512 * MIB)

        def stage(archive, root, relative, entry, file_limit):
            nonlocal total
            remaining = min(archive_limit - total, settings.max_unpacked_file_bytes, file_limit)
            if remaining <= 0:
                raise NasLimitError("이 원고와 사진 묶음의 용량 한도를 초과했습니다.")
            with TemporaryFile(dir=directory) as stream:
                try:
                    nas.download_file(f"{root}/{relative.as_posix()}", stream, remaining)
                except NasLimitError:
                    limit = f"{remaining / MIB:.1f} MiB"
                    raise NasLimitError(f"다운로드 크기 제한({limit})을 초과했습니다.") from None
                total += stream.tell()
                stream.seek(0)
                with archive.open(entry, "w") as destination:
                    shutil.copyfileobj(stream, destination)

        entry = f"1/{manuscript.name}"
        sources = {entry: (issue, manuscript.as_posix(), *name_parts(manuscript), article_id)}
        with ZipFile(path, "x") as archive:
            stage(archive, ARTICLE_ROOT, manuscript, entry, MAX_DOCUMENT)
            for index, photo in enumerate(photos, 1):
                entry = f"1/photos/{index}/{photo.name}"
                if index >= settings.max_archive_entries:
                    skip_file(result, photo, "원고 ZIP의 파일 수 한도를 초과했습니다.")
                    continue
                try:
                    stage(archive, PHOTO_ROOT, photo, entry, archive_limit)
                except NasDeadlineError:
                    raise
                except NasError as error:
                    skip_file(result, photo, str(error))
                    continue
                photo_sources[entry] = photo.as_posix()
        if not photo_sources and article_id is not None:
            return
        if path.stat().st_size > settings.max_upload_bytes:
            raise NasLimitError("이 원고와 사진 묶음의 용량 한도를 초과했습니다.")
        plan = parse_package(path, directory / "package", settings)
        saved = save_article_package(
            store,
            project_id,
            f"{issue}호 NAS.zip",
            directory,
            owned,
            plan,
            nas_sources=sources,
            nas_photos=photo_sources,
        )
        committed = True
        result.articles += len(saved["articles"])
        result.photos += saved["photo_count"]
        result.warnings.extend(w for w in saved["warnings"] if w not in result.warnings)
    finally:
        if not committed:
            for folder in reversed(owned):
                shutil.rmtree(folder)


def import_recent_issues(service, project_id, nas):
    article_issues = issue_folders(nas, ARTICLE_ROOT)
    photo_issues = issue_folders(nas, PHOTO_ROOT)
    result = NasImportResult(issues=[])
    for issue in sorted(article_issues.keys() | photo_issues.keys(), reverse=True)[:3]:
        item = NasIssueResult(issue=issue, warnings=[])
        result.issues.append(item)
        try:
            import_issue(
                service,
                project_id,
                nas,
                issue,
                article_issues.get(issue, set()),
                photo_issues.get(issue, set()),
                item,
            )
        except NasDeadlineError as error:
            item.error = str(error) + " 다시 실행하면 남은 파일을 이어서 가져옵니다."
            break
        except sqlite3.IntegrityError:
            item.error = "다른 요청이 원고를 등록했습니다. 자동 연동을 다시 실행해주세요."
        except (NasError, InvalidPackage) as error:
            item.error = str(error)
    return result
