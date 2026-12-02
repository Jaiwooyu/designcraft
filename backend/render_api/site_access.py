"""Optional operator access for the single-tenant editorial workspace."""

import os
from base64 import b64decode
from binascii import Error
from secrets import compare_digest
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse, Response

ACCESS_PATH = "/api/site-access"


class SiteAccess:
    def __init__(self, data_dir):
        user = os.getenv("DESIGNCRAFT_ACCESS_USER", "")
        password = os.getenv("DESIGNCRAFT_ACCESS_PASSWORD", "")
        if (user or password) and (
            not user
            or ":" in user
            or not user.isascii()
            or not 16 <= len(password) <= 1024
            or len(user) > 255
            or not password.isascii()
        ):
            raise RuntimeError(
                "Configure a site access user and an ASCII password of 16+ characters"
            )
        self.expected = f"{user}:{password}".encode() if user else b""
        self.marker = data_dir / ".site-access-required"

    @property
    def enabled(self):
        return bool(self.expected)

    def start(self):
        if self.enabled:
            self.marker.parent.mkdir(parents=True, exist_ok=True)
            self.marker.touch(exist_ok=True)
        elif self.marker.exists():
            raise RuntimeError("This workspace requires its site access credentials")

    def accepts(self, value):
        scheme, _, token = value.partition(" ")
        if scheme.lower() != "basic" or len(token) > 4096:
            return False
        try:
            presented = b64decode(token, validate=True)
        except (ValueError, Error):
            return False
        return compare_digest(presented, self.expected)


class SiteAccessMiddleware:
    def __init__(self, app, access):
        self.app = app
        self.access = access

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] == "/healthz":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if self.access.enabled and not self.access.accepts(headers.get("authorization", "")):
            response = JSONResponse(
                {"detail": "편집 작업자 로그인이 필요합니다."},
                status_code=401,
                headers={
                    "WWW-Authenticate": 'Basic realm="DesignCraft"',
                    "Cache-Control": "no-store",
                },
            )
        elif (
            self.access.enabled
            and scope["method"] not in {"GET", "HEAD", "OPTIONS"}
            and (
                headers.get("sec-fetch-site") in {"same-site", "cross-site"}
                or ("origin" in headers and not same_origin(headers))
            )
        ):
            response = JSONResponse({"detail": "허용되지 않는 요청 출처입니다."}, status_code=403)
        elif scope["path"] == ACCESS_PATH:
            response = Response(status_code=204, headers={"Cache-Control": "no-store"})
        else:

            async def send_api(message):
                if message["type"] == "http.response.start":
                    headers = MutableHeaders(scope=message)
                    if "no-store" not in headers.get("cache-control", ""):
                        headers["Cache-Control"] = "private, no-store"
                await send(message)

            await self.app(scope, receive, send_api if scope["path"].startswith("/api/") else send)
            return
        await response(scope, receive, send)


def same_origin(headers, *, secure=False):
    try:
        origin = urlsplit(headers.get("origin", ""))
        if origin.netloc != headers.get("host"):
            return False
        return origin.scheme == "https" or (
            origin.scheme == "http"
            and (not secure or origin.hostname in {"localhost", "127.0.0.1", "::1"})
        )
    except ValueError:
        return False
