"""Read-only access to the configured newspaper's Synology File Station."""

import json
import re
import time
from collections import deque
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from pathlib import PurePosixPath
from secrets import token_urlsafe
from threading import Lock
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .uploads import CHUNK

ORIGIN = "https://okinews.synology.me:5001"
NEWSROOM_ROOT = "/편집국공유문서/기사집배신"
PHOTO_ROOT = f"{NEWSROOM_ROOT}/사진"
ARTICLE_ROOT = f"{NEWSROOM_ROOT}/기사"
PHOTO_SUFFIXES = {".jpg", ".jpeg", ".png"}
MAX_SUBFOLDER_LENGTH = 2048
API_NAMES = ("SYNO.API.Auth", "SYNO.FileStation.List", "SYNO.FileStation.Download")
NAS_SESSION_SECONDS = 8 * 60 * 60


class NasError(ValueError):
    pass


class NasLimitError(NasError):
    pass


class NasDeadlineError(NasError):
    pass


@dataclass(repr=False, frozen=True)
class NasConnection:
    endpoints: dict
    sid: str


class NasSessions:
    def __init__(self):
        self.lock = Lock()
        self.sessions = {}
        self.login_attempts = deque()

    def allow_login(self, account):
        with self.lock:
            now = time.monotonic()
            while self.login_attempts and self.login_attempts[0][0] <= now - 60:
                self.login_attempts.popleft()
            if (
                len(self.login_attempts) >= 24
                or sum(name == account for _, name in self.login_attempts) >= 5
            ):
                return False
            self.login_attempts.append((now, account))
            return True

    def open(self, account, previous, connection):
        with self.lock:
            now = time.monotonic()
            self.sessions = {key: item for key, item in self.sessions.items() if item[0] > now}
            previous_item = self.sessions.pop(previous, None)
            previous_connection = previous_item[2] if previous_item else None
            if len(self.sessions) >= 32:
                raise NasLimitError("NAS 연결 한도에 도달했습니다. 잠시 후 다시 시도해주세요.")
            token = token_urlsafe(32)
            self.sessions[token] = (now + NAS_SESSION_SECONDS, account, connection)
            return token, previous_connection

    def get(self, account, token):
        with self.lock:
            item = self.sessions.get(token)
            if item and item[1] == account:
                if item[0] > time.monotonic():
                    return item[2]
                self.sessions.pop(token)
            return None

    def account(self, token):
        with self.lock:
            item = self.sessions.get(token)
            if item is None:
                return None
            if item[0] <= time.monotonic():
                self.sessions.pop(token)
                return None
            return item[1]

    def renew(self, account, token):
        with self.lock:
            now = time.monotonic()
            item = self.sessions.get(token)
            if item is None or item[1] != account or item[0] <= now:
                return False
            self.sessions[token] = (now + NAS_SESSION_SECONDS, item[1], item[2])
            return True

    def _take(self, account, token):
        item = self.sessions.get(token)
        if item and item[1] == account:
            return self.sessions.pop(token)[2]
        return None

    def close(self, account, token):
        with self.lock:
            return self._take(account, token)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def valid_name(value: str) -> bool:
    return (
        0 < len(value) <= 255
        and value.strip() not in {"", ".", ".."}
        and not any(ord(char) < 32 or char in "/\\\x7f" for char in value)
    )


def photo_name(value: str) -> bool:
    return valid_name(value) and PurePosixPath(value).suffix.lower() in PHOTO_SUFFIXES


def issue_path(folder: str, subfolder: str = "") -> str:
    if not valid_name(folder):
        raise NasError("호수 폴더 이름 한 개를 입력해주세요.")
    if subfolder and (
        len(subfolder) > MAX_SUBFOLDER_LENGTH
        or not all(valid_name(name) for name in subfolder.split("/"))
    ):
        raise NasError("호수 폴더 안의 상대 경로만 선택할 수 있습니다.")
    root = f"{PHOTO_ROOT}/{folder}"
    return f"{root}/{subfolder}" if subfolder else root


class PhotoNas:
    def __init__(self, account: str = "", password: str = "", *, connection=None, timeout=45):
        self.account = account
        self.password = password
        self.connection = connection
        self.opener = build_opener(NoRedirect)
        self.deadline = time.monotonic() + timeout

    def remaining(self):
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise NasDeadlineError("NAS 요청 시간이 초과되었습니다.")
        return remaining

    def request(self, endpoint, fields, *, post=False):
        encoded = urlencode(fields)
        url = f"{ORIGIN}/webapi/{endpoint}"
        return self.opener.open(
            Request(url, data=encoded.encode("ascii")) if post else Request(f"{url}?{encoded}"),
            timeout=min(10, self.remaining()),
        )

    def data(self, endpoint, fields, *, post=False):
        with self.request(endpoint, fields, post=post) as response:
            raw = bytearray()
            while chunk := response.read1(CHUNK):
                self.remaining()
                raw.extend(chunk)
                if len(raw) > CHUNK:
                    raise NasError("NAS 목록 응답이 너무 큽니다.")
        self.remaining()
        result = json.loads(raw)
        if not isinstance(result, dict) or result.get("success") is not True:
            raise NasError("NAS가 요청을 거부했습니다. 계정 권한과 폴더 이름을 확인해주세요.")
        return result.get("data", {})

    def endpoints(self):
        info = self.data(
            "query.cgi",
            {"api": "SYNO.API.Info", "version": 1, "method": "query", "query": ",".join(API_NAMES)},
        )
        endpoints = {}
        for api, version in zip(API_NAMES, (3, 2, 2), strict=True):
            item = info[api]
            path = item["path"]
            if not re.fullmatch(r"[A-Za-z0-9_.-]+\.cgi", path):
                raise NasError("NAS가 지원되는 API 경로를 반환하지 않았습니다.")
            version = max(version, item["minVersion"])
            if version > item["maxVersion"]:
                raise NasError("NAS File Station API 버전이 호환되지 않습니다.")
            endpoints[api] = (path, version)
        return endpoints

    def login(self, account, password):
        try:
            endpoints = self.endpoints()
            auth, auth_version = endpoints["SYNO.API.Auth"]
            fields = {"api": "SYNO.API.Auth", "version": auth_version, "session": "FileStation"}
            login = self.data(
                auth,
                {
                    **fields,
                    "method": "login",
                    "account": account,
                    "passwd": password,
                    "format": "sid",
                },
                post=True,
            )
            sid = login["sid"]
            if not isinstance(sid, str) or not 0 < len(sid) <= 1024:
                raise NasError("NAS 로그인 응답에 세션 정보가 없습니다.")
            return NasConnection(endpoints, sid)
        except (OSError, KeyError, TypeError, UnicodeError, json.JSONDecodeError):
            raise NasError("NAS에 연결하지 못했거나 올바른 응답을 받지 못했습니다.") from None

    def logout(self, connection):
        auth, version = connection.endpoints["SYNO.API.Auth"]
        with suppress(OSError, ValueError, TypeError, KeyError):
            self.data(
                auth,
                {
                    "api": "SYNO.API.Auth",
                    "version": version,
                    "session": "FileStation",
                    "method": "logout",
                    "_sid": connection.sid,
                },
                post=True,
            )

    @contextmanager
    def session(self, api):
        try:
            connection = self.connection or self.login(self.account, self.password)
            endpoint, version = connection.endpoints[api]
            try:
                yield endpoint, {"api": api, "version": version, "_sid": connection.sid}
            finally:
                if self.connection is None:
                    self.logout(connection)
        except (OSError, KeyError, TypeError, UnicodeError, json.JSONDecodeError):
            raise NasError("NAS에 연결하지 못했거나 올바른 응답을 받지 못했습니다.") from None

    def list_photos(self, folder, offset, limit, *, subfolder=""):
        files, next_offset = self.list_directory(issue_path(folder, subfolder), offset, limit)
        return {
            "names": [name for name, is_dir in files if not is_dir and photo_name(name)],
            "folders": [name for name, is_dir in files if is_dir],
            "next_offset": next_offset,
        }

    def list_directory(self, parent, offset, limit):
        self.check_path(parent)
        with self.session("SYNO.FileStation.List") as (endpoint, fields):
            data = self.data(
                endpoint,
                {
                    **fields,
                    "method": "list",
                    "folder_path": parent,
                    "offset": offset,
                    "limit": limit,
                },
                post=True,
            )
            files = data["files"]
            total = data["total"]
            if (
                not isinstance(files, list)
                or len(files) > limit
                or type(total) is not int
                or total < 0
                or (not files and offset < total)
            ):
                raise NasError("NAS가 올바른 파일 목록을 반환하지 않았습니다.")
            entries = [
                (entry["name"], entry["isdir"])
                for entry in files
                if isinstance(entry, dict)
                and type(entry.get("isdir")) is bool
                and isinstance(entry.get("name"), str)
                and valid_name(entry["name"])
            ]
            next_offset = offset + len(files)
            return entries, next_offset if next_offset < total else None

    @staticmethod
    def check_path(path):
        for root in (ARTICLE_ROOT, PHOTO_ROOT):
            if path == root:
                return
            if path.startswith(root + "/") and all(
                valid_name(part) for part in path[len(root) + 1 :].split("/")
            ):
                return
        raise NasError("기사집배신의 기사·사진 폴더 안에서만 파일을 가져올 수 있습니다.")

    def download(self, folder, name, stream, max_bytes, *, subfolder=""):
        parent = issue_path(folder, subfolder)
        if not photo_name(name):
            raise NasError("JPG 또는 PNG 사진 파일 이름을 입력해주세요.")
        self.download_file(f"{parent}/{name}", stream, max_bytes)
        stream.seek(0)

    def download_file(self, path, stream, max_bytes):
        self.check_path(path)
        with (
            self.session("SYNO.FileStation.Download") as (endpoint, fields),
            self.request(
                endpoint,
                {
                    **fields,
                    "method": "download",
                    "path": json.dumps([path], ensure_ascii=False),
                    "mode": "download",
                },
                post=True,
            ) as response,
        ):
            size = 0
            while chunk := response.read1(CHUNK):
                self.remaining()
                size += len(chunk)
                if size > max_bytes:
                    raise NasLimitError("NAS 파일이 업로드 크기 제한을 초과했습니다.")
                stream.write(chunk)
            self.remaining()
