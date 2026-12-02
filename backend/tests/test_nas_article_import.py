"""Recent issue selection, photo pairing, and repeated imports with synthetic files."""

import unittest
from dataclasses import replace
from io import BytesIO
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from uuid import UUID
from zipfile import ZipFile

from render_api.config import Settings
from render_api.editorial_store import Store
from render_api.nas_article_import import candidate, import_recent_issues, photo_owner
from render_api.photo_nas import ARTICLE_ROOT, PHOTO_ROOT, NasLimitError

PNG = b"\x89PNG\r\n\x1a\n"
BODY = "학교에서 주민 행사에 참여했다."


class FixtureNas:
    def __init__(self):
        self.files = {}
        self.downloads = []

    def list_directory(self, path, offset, limit):
        prefix = path + "/"
        children = {}
        for name in self.files:
            if name.startswith(prefix):
                child, slash, _ = name.removeprefix(prefix).partition("/")
                children[child] = bool(slash)
        page = sorted(children.items())
        return page[offset : offset + limit], (
            offset + limit if offset + limit < len(page) else None
        )

    def download_file(self, path, stream, max_bytes):
        data = self.files[path]
        if len(data) > max_bytes:
            raise NasLimitError("fixture exceeds the file limit")
        self.downloads.append(path)
        stream.write(data)


def hwpx():
    archive = BytesIO()
    with ZipFile(archive, "w") as document:
        document.writestr("Contents/section0.xml", f"<s><p><t>{BODY}</t></p></s>")
    return archive.getvalue()


class TestNasArticleImport(unittest.TestCase):
    def test_photo_owner_requires_unique_match_and_rejects_other_reporter(self):
        files = [
            PurePosixPath("김기자_마을 주민 행사.hwp"),
            PurePosixPath("김기자_마을 주민 회의.hwp"),
            PurePosixPath("박기자_학교 풍경.hwp"),
        ]
        candidates = [candidate(item) for item in files]
        for photo, expected in (
            ("김기자_마을 주민 행사 사진 2.jpg", files[0]),
            ("김기자_마을주민행샤.jpg", files[0]),
            ("김기자_마을 주민 모임.jpg", None),
            ("김기자_학교 풍경.jpg", None),
            ("서로 다른 파일.jpg", None),
        ):
            with self.subTest(photo=photo):
                self.assertEqual(photo_owner(PurePosixPath(photo), candidates), expected)

    def test_three_latest_issues_repeat_and_late_photo_keep_existing_article(self):
        nas = FixtureNas()
        for issue in (99, 100, 101, 102, 105, 106):
            nas.files[f"{ARTICLE_ROOT}/제{issue}호/원고/김기자_학교 풍경.hwpx"] = hwpx()
            nas.files[f"{PHOTO_ROOT}/{issue}/박기자_학교 풍경.png"] = PNG
            nas.files[f"{PHOTO_ROOT}/{issue}/김기자_학교풍경_1.png"] = PNG
        nas.files[f"{ARTICLE_ROOT}/공지/무시.txt"] = b"ignore"
        with TemporaryDirectory() as data:
            store = Store(Path(data))
            store.start()
            settings = Settings(renderer=Path("unused"), data_dir=Path(data))
            service = SimpleNamespace(store=store, settings=settings)
            with store.transaction() as db:
                project = UUID(store.nas_project(db, "fixture"))
            result = import_recent_issues(service, project, nas)
            self.assertEqual([item.issue for item in result.issues], [106, 105, 102])
            self.assertTrue(all(item.error is None for item in result.issues), result)
            self.assertTrue(all(item.unmatched_photos == 1 for item in result.issues))
            self.assertEqual(len(nas.downloads), 6)
            self.assertFalse(
                any(
                    "/99" in path
                    or "/100" in path
                    or "/101" in path
                    or "/제99" in path
                    or "/제100" in path
                    or "/제101" in path
                    or "박기자" in path
                    for path in nas.downloads
                )
            )
            with store.transaction() as db:
                items = store.list(db, project, "article", 20, 0)["items"]
                self.assertEqual(len(items), 3)
                article = next(item for item in items if item["data"]["nas_issue"] == 106)
                self.assertEqual(article["data"]["title"], "학교 풍경")
                self.assertEqual(article["data"]["reporter"], "김기자")
                self.assertEqual(article["data"]["body"], BODY)
                self.assertEqual(len(article["data"]["photos"]), 1)
                modified = {**article["data"], "title": "수정한 기사 제목"}
                store.update(db, article, modified)
            nas.downloads.clear()
            repeated = import_recent_issues(service, project, nas)
            self.assertTrue(all(item.skipped_articles == 1 for item in repeated.issues))
            self.assertFalse(nas.downloads)

            nas.files[f"{ARTICLE_ROOT}/제106호/원고/김기자_신규 행사.txt"] = "새 취재 원고".encode()
            nas.files[f"{PHOTO_ROOT}/106/추가/김기자_학교풍경_2.png"] = PNG
            nas.files[f"{ARTICLE_ROOT}/제105호/원고/손상.hwpx"] = b"bad document"
            later = import_recent_issues(service, project, nas)
            self.assertEqual((later.issues[0].articles, later.issues[0].photos), (1, 1))
            self.assertIsNone(later.issues[0].error)
            self.assertIsNone(later.issues[1].error)
            self.assertEqual(later.issues[1].skipped_files, 1)
            self.assertIsNone(later.issues[2].error)
            with store.transaction() as db:
                self.assertEqual(store.list(db, project, "article", 20, 0)["total"], 4)
                latest = store.get(db, article["id"], "article", project)
                self.assertEqual(latest["data"]["title"], "수정한 기사 제목")
                self.assertEqual(len(latest["data"]["photos"]), 2)

    def test_realistic_folders_decorations_and_existing_headline(self):
        sources = [
            ("이기자_마을장터.hwp", ""),
            ("이기자_솔빛요가교실 상가탐방.hwp", ""),
            ("오기자_솔내 교육기획.hwp", ""),
            ("최기자_본예산 시정연설.hwp", ""),
            ("최기자_洪민우 도시농업 5분발언.hwp", ""),
            ("최기자_솔내군의회 건의문 상정.hwp", "가람문화센터, 솔내로 이전해야"),
            ("1909호 사건사고.hwp", ""),
        ]
        candidates = [candidate(PurePosixPath(name), title) for name, title in sources]
        fixtures = {
            "이기자_마을장터/[대표]마을장터 (3).JPG": 0,
            "이기자_솔빛요가교실/[대표]솔빛요가교실 (2).JPG": 1,
            "오기자_솔내/솔내-농촌체험학교 (10).JPG": 2,
            "최기자_본예산 사진2(대표2).jpg": 3,
            "최기자_시정연설2.jpg": 3,
            "최기자_도시 농업.jpg": 4,
            "최기자_가람문화센터.jpg": 5,
            "1909호 사건사고/1909호 사건사고(1. 솔내면 느티리).jpg": 6,
            "이기자_마을장터/솔빛요가교실 (2).jpg": None,
            "오기자_솔내/박기자_솔내 (1).jpg": None,
            "최기자_11월 의원간담회.jpg": None,
        }
        for photo, expected in fixtures.items():
            with self.subTest(photo=photo):
                self.assertEqual(
                    photo_owner(PurePosixPath(f"1909호/{photo}"), candidates),
                    candidates[expected].path if expected is not None else None,
                )

    def test_oversized_file_does_not_discard_issue_or_other_photos(self):
        nas = FixtureNas()
        for name in ("학교 행사", "마을 소식", "긴 원고"):
            nas.files[f"{ARTICLE_ROOT}/1866호/김기자_{name}.txt"] = BODY.encode()
        nas.files[f"{ARTICLE_ROOT}/1866호/김기자_긴 원고.txt"] = b"x" * 1025
        nas.files[f"{PHOTO_ROOT}/1866호/김기자_학교 행사/학교 행사 (1).png"] = PNG + b"x" * 1024
        nas.files[f"{PHOTO_ROOT}/1866호/김기자_학교 행사/학교 행사 (2).png"] = PNG
        nas.files[f"{PHOTO_ROOT}/1866호/김기자_마을 소식.png"] = PNG
        with TemporaryDirectory() as data:
            root = Path(data)
            store = Store(root)
            store.start()
            settings = replace(
                Settings(renderer=Path("unused"), data_dir=root), max_unpacked_file_bytes=1024
            )
            service = SimpleNamespace(store=store, settings=settings)
            with store.transaction() as db:
                project = UUID(store.nas_project(db, "fixture"))
            issue = import_recent_issues(service, project, nas).issues[0]
            self.assertIsNone(issue.error)
            self.assertEqual((issue.articles, issue.photos, issue.skipped_files), (2, 2, 2))
            self.assertEqual(issue.unmatched_photos, 0)
            self.assertTrue(any("학교 행사 (1).png" in warning for warning in issue.warnings))
            self.assertTrue(any("긴 원고.txt" in warning for warning in issue.warnings))
            with store.transaction() as db:
                self.assertEqual(store.list(db, project, "article", 20, 0)["total"], 2)
