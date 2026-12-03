"""Bounded plain-text manuscript import. Never execute macros, scripts or external links.

HWP 5 records follow Hancom's published format, revision 1.3:
https://cdn.hancom.com/link/docs/한글문서파일형식_5.0_revision1.3.pdf
"""

import argparse
import json
import re
import struct
import zlib
from dataclasses import replace
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile

import olefile
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from .config import MIB, Settings
from .uploads import (
    InvalidPackage,
    archive_entries,
    check_directory,
    extract_entries,
    ignored_member,
)

MANUSCRIPTS = {".txt", ".docx", ".hwp", ".hwpx"}
PHOTOS = {".jpg", ".jpeg", ".png"}
MAX_DOCUMENT = 16 * MIB
MAX_XML = 8 * MIB
MAX_TEXT = 200_000
MAX_MANIFEST = 256 * 1024


def structured_article(destination, parts, available):
    """Read explicit article.json field/photo references, without inferring ownership."""
    manifest = destination.joinpath(*parts)
    with manifest.open("rb") as stream:
        raw = stream.read(MAX_MANIFEST + 1)
    if len(raw) > MAX_MANIFEST:
        raise InvalidPackage("article.json exceeds 256 KiB")
    data = json.loads(raw.decode("utf-8-sig"))
    if not isinstance(data, dict):
        raise InvalidPackage("article.json must contain an object")
    consumed = set()

    def reference(value, extensions):
        if not isinstance(value, str) or len(value) > 4096:
            raise InvalidPackage("Invalid article file reference")
        path = PurePosixPath(value.replace("\\", "/"))
        if (
            path.is_absolute()
            or not path.parts
            or len(path.parts) > 8
            or any(p in {".", ".."} or ":" in p or "\x00" in p for p in path.parts)
        ):
            raise InvalidPackage("Article references must remain inside their article folder")
        target = tuple(parts[:-1]) + path.parts
        if target not in available or Path(target[-1]).suffix.lower() not in extensions:
            raise InvalidPackage(f"Article file is missing or unsupported: {value}")
        consumed.add(target)
        return target

    def field(file_key, fallback, *, required=False):
        if data.get(file_key):
            target = reference(data[file_key], MANUSCRIPTS)
            return manuscript_text(destination.joinpath(*target))
        value = data.get(fallback, "")
        if not isinstance(value, str) or (required and not value.strip()):
            raise InvalidPackage(f"Missing or invalid article field: {file_key}")
        return value

    title = field("title_file", "title", required=True).strip()
    subtitle = field("lead_file", "subtitle").strip()
    body = field("body_file", "body", required=True)
    reporter = data.get("byline", "")
    if (
        not isinstance(reporter, str)
        or not title
        or len(title) > 4096
        or len(subtitle) > 4096
        or len(reporter) > 4096
        or len(body) > MAX_TEXT
    ):
        raise InvalidPackage("Structured article text exceeds its field limits")
    if data.get("captions_file"):
        reference(data["captions_file"], MANUSCRIPTS)
    figures, captions = data.get("figures", []), data.get("captions", [])
    if not isinstance(figures, list) or len(figures) > 32:
        raise InvalidPackage("An article supports at most 32 explicit photos")
    if not isinstance(captions, list) or len(captions) > 64:
        raise InvalidPackage("Invalid article captions")
    photos, ids = [], {}
    for figure in figures:
        if not isinstance(figure, dict):
            raise InvalidPackage("Invalid article figure")
        identifier = figure.get("id")
        if not isinstance(identifier, str) or not 1 <= len(identifier) <= 128 or identifier in ids:
            raise InvalidPackage("Article figure IDs must be unique non-empty strings")
        entry = "/".join(reference(figure.get("file"), PHOTOS))
        if entry in photos:
            raise InvalidPackage("Duplicate article photo reference")
        ids[identifier] = entry
        photos.append(entry)
    photo_captions = {entry: [] for entry in photos}
    for caption in captions:
        if not isinstance(caption, dict) or not isinstance(caption.get("text"), str):
            raise InvalidPackage("Invalid article caption text")
        targets = caption.get("figures")
        if (
            not isinstance(targets, list)
            or not targets
            or len(targets) > 32
            or any(not isinstance(target, str) or target not in ids for target in targets)
        ):
            raise InvalidPackage("Caption must reference an existing article figure")
        for target in dict.fromkeys(targets):
            photo_captions[ids[target]].append(caption["text"])
    photo_captions = {entry: "\n".join(values) for entry, values in photo_captions.items()}
    if any(len(value) > 4096 for value in photo_captions.values()):
        raise InvalidPackage("Article caption exceeds 4096 characters")
    return {
        "path": "/".join(parts),
        "title": title,
        "subtitle": subtitle,
        "body": body,
        "reporter": reporter,
        "photos": photos,
        "captions": photo_captions,
        "structured": True,
    }, consumed


def xml_text(raw):
    root = ElementTree.fromstring(raw, forbid_dtd=True)
    # Validate depth and node count before traversing; no recursive tree walks.
    stack = [(root, 0)]
    count = 0
    while stack:
        node, depth = stack.pop()
        count += 1
        if depth > 128 or count > 200_000:
            raise InvalidPackage("Document XML exceeds depth or element limits")
        stack.extend((child, depth + 1) for child in node)
    output = []
    length = 0
    stack = [(root, False, False)]
    while stack:
        node, closing, parent_text = stack.pop()
        name = node.tag.rsplit("}", 1)[-1]
        if closing:
            value = "\n" if name == "p" else ""
        else:
            if name == "del":
                continue
            in_text = parent_text or name == "t"
            value = node.text or "" if in_text else ""
            if name in {"tab"}:
                value = "\t"
            elif name in {"br", "cr", "lineBreak"}:
                value = "\n"
            stack.append((node, True, parent_text))
            for child in reversed(node):
                stack.append((child, False, in_text))
        if closing and parent_text:
            value += node.tail or ""
        length += len(value)
        if length > MAX_TEXT:
            raise InvalidPackage("Manuscript exceeds 200,000 characters")
        output.append(value)
    return "".join(output).rstrip("\n")


def zipped_text(path, kind):
    limits = Settings(
        renderer=Path("unused"),
        data_dir=path.parent,
        max_unpacked_file_bytes=MAX_DOCUMENT,
        max_unpacked_bytes=32 * MIB,
    )
    check_directory(path, limits.max_archive_entries)
    with ZipFile(path) as archive:
        entries = archive_entries(archive, limits)
        names = {"/".join(parts): info for info, parts in entries}
        if kind == ".docx":
            sections = ["word/document.xml"]
        else:
            sections = sorted(
                (name for name in names if re.fullmatch(r"Contents/section\d+\.xml", name)),
                key=lambda name: int(re.search(r"\d+", name).group()),
            )
        if not sections or len(sections) > 128 or any(s not in names for s in sections):
            raise InvalidPackage("No supported document body was found")
        texts = []
        for name in sections:
            if names[name].file_size > MAX_XML:
                raise InvalidPackage("Document XML exceeds 8 MiB")
            texts.append(xml_text(archive.read(names[name])))
            if sum(map(len, texts)) > MAX_TEXT:
                raise InvalidPackage("Manuscript exceeds 200,000 characters")
        return "\n".join(texts)


def hwp_paragraph(raw):
    if len(raw) % 2:
        raise InvalidPackage("Invalid HWP paragraph length")
    # Inline/extended controls occupy eight UTF-16 code units, including the markers.
    extended = set(range(1, 10)) | {11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23}
    output = bytearray()
    offset = 0
    while offset < len(raw):
        code = struct.unpack_from("<H", raw, offset)[0]
        if code in extended:
            if offset + 16 > len(raw):
                raise InvalidPackage("Truncated HWP inline control")
            if code == 9:
                output.extend(b"\t\x00")
            offset += 16
            continue
        if code >= 32:
            output.extend(raw[offset : offset + 2])
        elif code in {10, 13}:
            output.extend(b"\n\x00")
        elif code == 24:
            output.extend(b"-\x00")
        elif code in {30, 31}:
            output.extend(b" \x00")
        offset += 2
    return output.decode("utf-16-le")


def hwp_text(path):
    with olefile.OleFileIO(path, raise_defects=olefile.DEFECT_INCORRECT) as document:
        if not document.exists("FileHeader") or document.get_size("FileHeader") != 256:
            raise InvalidPackage("Only HWP 5.x manuscripts are supported")
        header = document.openstream("FileHeader").read()
        if not header.startswith(b"HWP Document File\0") or header[35] != 5:
            raise InvalidPackage("Only HWP 5.x manuscripts are supported")
        flags = struct.unpack_from("<I", header, 36)[0]
        if flags & (2 | 4 | 16 | 256 | 1024):
            raise InvalidPackage(
                "Password-protected, distribution and DRM HWP files are unsupported"
            )
        sections = sorted(
            (
                p
                for p in document.listdir()
                if len(p) == 2 and p[0] == "BodyText" and re.fullmatch(r"Section\d+", p[1])
            ),
            key=lambda parts: int(parts[1][7:]),
        )
        if not sections or len(sections) > 128:
            raise InvalidPackage("HWP has no supported body or too many sections")
        output = []
        total = length = records = 0
        for section in sections:
            if document.get_size(section) > MAX_DOCUMENT:
                raise InvalidPackage("HWP section exceeds its size limit")
            raw = document.openstream(section).read()
            if flags & 1:
                inflater = zlib.decompressobj(-15)
                raw = inflater.decompress(raw, MAX_XML + 1)
                trailer = inflater.unused_data
                valid_trailer = not trailer or (
                    len(trailer) == 8
                    and struct.unpack("<II", trailer) == (zlib.crc32(raw), len(raw))
                )
                if len(raw) > MAX_XML or not inflater.eof or not valid_trailer:
                    raise InvalidPackage("Invalid or oversized compressed HWP section")
            total += len(raw)
            if len(raw) > MAX_XML or total > 32 * MIB:
                raise InvalidPackage("HWP expanded text exceeds its size limit")
            offset = 0
            while offset < len(raw):
                records += 1
                if records > 100_000 or offset + 4 > len(raw):
                    raise InvalidPackage("Invalid HWP record count or header")
                record = struct.unpack_from("<I", raw, offset)[0]
                offset += 4
                size = record >> 20
                if size == 0xFFF:
                    if offset + 4 > len(raw):
                        raise InvalidPackage("Truncated HWP extended record")
                    size = struct.unpack_from("<I", raw, offset)[0]
                    offset += 4
                if offset + size > len(raw):
                    raise InvalidPackage("Truncated HWP record")
                if record & 0x3FF == 67:  # HWPTAG_PARA_TEXT
                    text = hwp_paragraph(raw[offset : offset + size])
                    length += len(text)
                    if length > MAX_TEXT:
                        raise InvalidPackage("Manuscript exceeds 200,000 characters")
                    output.append(text)
                offset += size
        return "".join(output).rstrip("\n")


def manuscript_text(path):
    if path.stat().st_size > MAX_DOCUMENT:
        raise InvalidPackage("Manuscript file exceeds 16 MiB")
    kind = path.suffix.lower()
    try:
        if kind == ".txt":
            raw = path.read_bytes()
            encoding = "utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
            try:
                text = raw.decode(encoding)
            except UnicodeDecodeError:
                text = raw.decode("cp949")
            if "\0" in text:
                raise InvalidPackage("TXT contains binary data")
        elif kind in {".docx", ".hwpx"}:
            text = zipped_text(path, kind)
        else:
            text = hwp_text(path)
    except (
        OSError,
        ValueError,
        BadZipFile,
        zlib.error,
        ElementTree.ParseError,
        DefusedXmlException,
    ) as error:
        raise InvalidPackage(f"원고를 읽지 못했습니다: {error}") from error
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if not text.strip() or len(text) > MAX_TEXT:
        raise InvalidPackage("원고 본문은 비어 있지 않은 200,000자 이하여야 합니다")
    return text


def infer_article_fields(text, photos):
    """Split a strongly signalled newspaper manuscript without guessing ambiguous captions."""
    lines = text.splitlines()
    if len(lines) < 4 or not lines[0].strip() or len(lines[0].strip()) > 256:
        return None
    header_end = 1
    while header_end < len(lines) and (
        not lines[header_end].strip() or lines[header_end].lstrip().startswith("-")
    ):
        header_end += 1
    subtitle = "\n".join(line.lstrip()[1:].lstrip() for line in lines[1:header_end] if line.strip())
    if not subtitle.strip():
        # Some newsroom manuscripts omit the leading hyphen. Only infer the
        # heading block when a distinctly long body paragraph follows it.
        candidates = []
        header_end = 1
        while header_end < len(lines):
            line = lines[header_end].strip()
            if not line:
                header_end += 1
                continue
            if len(line) >= 120:
                break
            if len(line) > 100 or len(candidates) >= 4:
                return None
            candidates.append(line)
            header_end += 1
        if not candidates or header_end >= len(lines):
            return None
        subtitle = "\n".join(candidates)
    byline = re.compile(
        r"^[가-힣A-Za-z][가-힣A-Za-z·\s]{0,30}\s+[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$"
    )
    reporter_indices = [
        i for i in range(header_end, len(lines)) if byline.fullmatch(lines[i].strip())
    ]
    if len(reporter_indices) != 1:
        return None
    reporter_index = reporter_indices[0]
    body = "\n".join(lines[header_end:reporter_index]).strip()
    if not body:
        return None
    tail = [line for line in lines[reporter_index + 1 :] if line.strip()]
    captions = {}
    if tail:
        marker = re.fullmatch(r"사진\s*설명\s*(?:[:：]\s*(.*))?", tail[0].strip())
        if not marker or len(photos) != 1:
            return None
        caption = "\n".join(([marker.group(1)] if marker.group(1) else []) + tail[1:]).strip()
        if not caption or len(caption) > 4096:
            return None
        captions[photos[0]] = caption
    return {
        "title": lines[0].strip(),
        "subtitle": subtitle,
        "body": body,
        "reporter": lines[reporter_index].strip(),
        "captions": captions,
        "inferred": True,
    }


def package_plan(path, destination, settings):
    check_directory(path, settings.max_archive_entries)
    warnings = []
    with ZipFile(path) as archive:
        entries = [(i, p) for i, p in archive_entries(archive, settings) if not ignored_member(p)]
        selected = [
            (i, p)
            for i, p in entries
            if Path(p[-1]).suffix.lower() in MANUSCRIPTS | PHOTOS or p[-1].lower() == "article.json"
        ]
        for _, parts in entries:
            if (
                Path(parts[-1]).suffix.lower() not in MANUSCRIPTS | PHOTOS
                and parts[-1].lower() != "article.json"
            ):
                warnings.append(f"가져오지 않은 파일: {'/'.join(parts)}")
        manuscripts = [p for _, p in selected if Path(p[-1]).suffix.lower() in MANUSCRIPTS]
        manifests = [p for _, p in selected if p[-1].lower() == "article.json"]
        if len(manifests) > 64 or len(manuscripts) > 320 or not (manuscripts or manifests):
            raise InvalidPackage("ZIP에 TXT, DOCX, HWP, HWPX 원고를 1~64개 포함해주세요")
        if any(i.file_size > MAX_MANIFEST for i, p in selected if p in manifests):
            raise InvalidPackage("article.json exceeds 256 KiB")
        if any(i.file_size > MAX_DOCUMENT for i, p in selected if p in manuscripts):
            raise InvalidPackage("Manuscript file exceeds 16 MiB")
        extract_entries(archive, selected, destination, settings)
    articles = []
    available = {tuple(p) for _, p in selected}
    consumed = set()
    claimed_photos = set()
    for parts in manifests:
        article, used = structured_article(destination, parts, available)
        if consumed.intersection(p for p in used if Path(p[-1]).suffix.lower() in MANUSCRIPTS):
            raise InvalidPackage("Multiple article manifests reference the same manuscript")
        consumed.update(used)
        claimed_photos.update(article["photos"])
        articles.append(article)
    for parts in manuscripts:
        if tuple(parts) in consumed:
            continue
        source = destination.joinpath(*parts)
        try:
            body = manuscript_text(source)
        except Exception as error:
            raise InvalidPackage(f"{'/'.join(parts)}: {error}") from error
        articles.append({"path": "/".join(parts), "title": source.stem, "body": body, "photos": []})
    if not 1 <= len(articles) <= 64:
        raise InvalidPackage("ZIP supports 1–64 complete articles")
    if sum(len(a["body"]) for a in articles) > 2_000_000:
        raise InvalidPackage("ZIP manuscript text exceeds 2,000,000 characters")
    photos = []
    for _, parts in selected:
        if Path(parts[-1]).suffix.lower() not in PHOTOS:
            continue
        photo = destination.joinpath(*parts)
        with photo.open("rb") as stream:
            header = stream.read(8)
        if not (
            header.startswith(b"\x89PNG\r\n\x1a\n")
            if photo.suffix.lower() == ".png"
            else header.startswith(b"\xff\xd8\xff")
        ):
            raise InvalidPackage(f"사진 파일 내용이 확장자와 다릅니다: {'/'.join(parts)}")
        entry = "/".join(parts)
        photos.append(entry)
        if entry in claimed_photos:
            continue
        candidates = []
        for depth in range(len(parts) - 1, -1, -1):
            candidates = [
                a
                for a in articles
                if not a.get("structured")
                and Path(a["path"]).parent.as_posix() == ("/".join(parts[:depth]) or ".")
            ]
            if candidates:
                break
        if len(candidates) > 1:
            stem = photo.stem.casefold()
            candidates = [
                a
                for a in candidates
                if stem == Path(a["path"]).stem.casefold()
                or re.fullmatch(re.escape(Path(a["path"]).stem.casefold()) + r"[ _-]\d+", stem)
            ]
        if len(candidates) == 1 and len(candidates[0]["photos"]) < 32:
            candidates[0]["photos"].append(entry)
        else:
            warnings.append(f"기사 연결을 확인할 사진: {entry}")
    for article in articles:
        if not article.get("structured"):
            inferred = infer_article_fields(article["body"], article["photos"])
            if inferred:
                article.update(inferred)
    if manifests:
        warnings.insert(
            0, "article.json의 제목·부제·본문·기자명과 명시된 사진·캡션 연결을 가져왔습니다."
        )
    if any(a.get("inferred") for a in articles):
        warnings.insert(
            0,
            "원고의 제목·부제·기자명과 사진 설명을 추정 분리하고 부제 줄머리 '-'를 제거했습니다. "
            "원문과 연결을 확인해주세요.",
        )
    if any(not a.get("structured") and not a.get("inferred") for a in articles):
        warnings.insert(
            0, "일반 원고의 제목은 파일명으로 등록합니다. 본문·사진 연결·캡션을 확인해주세요."
        )
    if any(Path(p[-1]).suffix.lower() != ".txt" for p in manuscripts):
        warnings.insert(
            1,
            "문서 본문을 일반 텍스트로 가져왔습니다. "
            "서식·표 구조·수식·내장 그림은 재현하지 않습니다.",
        )
    return {"articles": articles, "photos": photos, "warnings": warnings}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--bytes", type=int, required=True)
    parser.add_argument("--file-bytes", type=int, required=True)
    parser.add_argument("--entries", type=int, required=True)
    args = parser.parse_args()
    # POSIX bounds complement the portable input/decompression/tree budgets above.
    try:
        import resource
    except ImportError:
        resource = None
    if resource is not None:
        for kind, requested in ((resource.RLIMIT_AS, 512 * MIB), (resource.RLIMIT_CPU, 30)):
            try:
                _, hard = resource.getrlimit(kind)
                limit = requested if hard == resource.RLIM_INFINITY else min(requested, hard)
                resource.setrlimit(kind, (limit, limit))
            except (OSError, ValueError):
                # Some platforms expose a limit but do not permit setting it. Other input,
                # decompression and subprocess time bounds continue to apply.
                pass
    settings = replace(
        Settings(renderer=Path("unused"), data_dir=args.destination),
        max_unpacked_bytes=args.bytes,
        max_unpacked_file_bytes=args.file_bytes,
        max_archive_entries=args.entries,
    )
    try:
        plan = package_plan(args.path, args.destination, settings)
        (args.destination.parent / "import-plan.json").write_text(
            json.dumps(plan, ensure_ascii=False), encoding="utf-8"
        )
    except Exception as error:
        print(json.dumps({"error": str(error)[:2000]}, ensure_ascii=False))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
