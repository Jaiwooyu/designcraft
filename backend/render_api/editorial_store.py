"""SQLite transactions protect revisions and queue transitions, including simultaneous requests."""

import json
import sqlite3
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException

INTERNAL_ACCESS = object()
request_nas_project = ContextVar("request_nas_project", default=INTERNAL_ACCESS)


def now():
    return datetime.now(UTC).isoformat()


def identifier(value):
    return UUID(str(value)).hex


class Store:
    def __init__(self, root: Path, limit=2048):
        self.root = root.resolve()
        self.limit = limit

    @contextmanager
    def transaction(self):
        connection = sqlite3.connect(self.root / "editorial.sqlite3", timeout=15)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                yield connection
        finally:
            connection.close()

    def start(self):
        self.root.mkdir(parents=True, exist_ok=True)
        with self.transaction() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS resources (id TEXT PRIMARY KEY, project TEXT, "
                "kind TEXT, version INTEGER, created TEXT, updated TEXT, data TEXT)"
            )
            db.execute("CREATE INDEX IF NOT EXISTS resource_project ON resources(project,kind)")
            db.execute(
                "CREATE TABLE IF NOT EXISTS nas_projects "
                "(project TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS nas_article_sources (project TEXT, path TEXT, "
                "article TEXT NOT NULL, PRIMARY KEY (project, path))"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS nas_article_photos (project TEXT, path TEXT, "
                "article TEXT NOT NULL, PRIMARY KEY (project, path))"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS shared_sources ("
                "id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, entry TEXT NOT NULL, "
                "size INTEGER NOT NULL, sha256 TEXT NOT NULL)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS events (sequence INTEGER PRIMARY KEY "
                "AUTOINCREMENT, resource TEXT, type TEXT, at TEXT, data TEXT)"
            )

    def decode(self, row):
        return dict(
            id=row["id"],
            project_id=row["project"],
            kind=row["kind"],
            version=row["version"],
            created_at=row["created"],
            updated_at=row["updated"],
            data=json.loads(row["data"]),
        )

    def get(self, db, resource_id, kind=None, project=None):
        row = db.execute(
            "SELECT * FROM resources WHERE id=?", (identifier(resource_id),)
        ).fetchone()
        if (
            row is None
            or (kind and row["kind"] != kind)
            or (project and row["project"] != identifier(project))
            or not self.can_access(db, row["project"])
        ):
            raise HTTPException(404, "Resource not found")
        return self.decode(row)

    def can_access(self, db, project):
        authorized = request_nas_project.get()
        return (
            authorized is INTERNAL_ACCESS
            or authorized == project
            or db.execute("SELECT 1 FROM nas_projects WHERE project=?", (project,)).fetchone()
            is None
        )

    def nas_project(self, db, account):
        row = db.execute("SELECT project FROM nas_projects WHERE account=?", (account,)).fetchone()
        if row is not None:
            return row["project"]
        resource = self.create(db, None, "project", {"name": "내 NAS 작업공간"})
        db.execute("INSERT INTO nas_projects VALUES (?, ?)", (resource["id"], account))
        return resource["id"]

    def create(self, db, project, kind, data, resource_id=None):
        if db.execute("SELECT count(*) FROM resources").fetchone()[0] >= self.limit:
            raise HTTPException(429, "Resource storage limit reached")
        key = resource_id or uuid4().hex
        timestamp = now()
        db.execute(
            "INSERT INTO resources VALUES (?,?,?,?,?,?,?)",
            (
                key,
                identifier(project or key),
                kind,
                1,
                timestamp,
                timestamp,
                json.dumps(data, ensure_ascii=False),
            ),
        )
        self.event(db, key, "created", {"kind": kind})
        return self.get(db, key)

    def update(self, db, resource, data, expected=None, event="updated"):
        if expected is not None and resource["version"] != expected:
            raise HTTPException(
                409, {"code": "version_conflict", "current_version": resource["version"]}
            )
        db.execute(
            "UPDATE resources SET data=?,version=version+1,updated=? WHERE id=?",
            (json.dumps(data, ensure_ascii=False), now(), resource["id"]),
        )
        self.event(db, resource["id"], event, {"status": data.get("status")})
        return self.get(db, resource["id"])

    def event(self, db, resource_id, kind, data):
        db.execute(
            "INSERT INTO events(resource,type,at,data) VALUES(?,?,?,?)",
            (resource_id, kind, now(), json.dumps(data)),
        )

    def list(self, db, project, kind, limit, offset):
        if not self.can_access(db, identifier(project)):
            raise HTTPException(404, "Resource not found")
        args = (identifier(project), kind)
        total = db.execute(
            "SELECT count(*) FROM resources WHERE project=? AND kind=?", args
        ).fetchone()[0]
        rows = db.execute(
            "SELECT * FROM resources WHERE project=? AND kind=? ORDER BY created DESC "
            "LIMIT ? OFFSET ?",
            (*args, limit, offset),
        ).fetchall()
        return dict(
            items=[self.decode(row) for row in rows], total=total, limit=limit, offset=offset
        )

    def list_articles(self, db, project, query, issue, sort, limit, offset):
        if not self.can_access(db, identifier(project)):
            raise HTTPException(404, "Resource not found")
        number = "json_extract(data, '$.nas_issue')"
        base = "FROM resources WHERE project=? AND kind='article'"
        args = [identifier(project)]
        available = {row[0] for row in db.execute(f"SELECT DISTINCT {number} {base}", args)}
        selected = base
        if issue == "unassigned":
            selected += f" AND {number} IS NULL"
        elif issue is not None:
            selected += f" AND {number}=?"
            args.append(int(issue))
        if query:
            selected += (
                " AND instr(lower(coalesce(json_extract(data, '$.title'), '') || ' ' || "
                "coalesce(json_extract(data, '$.reporter'), '') || ' ' || "
                f"coalesce({number} || '호', '')), lower(?)) > 0"
            )
            args.append(query)
        order = {
            "registered": "",
            "issue-desc": f"{number} DESC NULLS LAST, ",
            "issue-asc": f"{number} ASC NULLS LAST, ",
        }[sort]
        total = db.execute(f"SELECT count(*) {selected}", args).fetchone()[0]
        rows = db.execute(
            f"SELECT * {selected} ORDER BY {order}created DESC, id DESC LIMIT ? OFFSET ?",
            (*args, limit, offset),
        ).fetchall()
        return dict(
            items=[self.decode(row) for row in rows],
            total=total,
            limit=limit,
            offset=offset,
            issues=sorted((item for item in available if item is not None), reverse=True),
            has_unassigned=None in available,
        )

    def path(self, *parts):
        candidate = self.root.joinpath(*parts).resolve()
        if not candidate.is_relative_to(self.root) or candidate == self.root:
            raise ValueError("Storage path escapes configured root")
        return candidate
