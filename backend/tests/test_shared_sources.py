from zipfile import ZipFile

import pytest
from test_editorial import result

from render_api.install_shared_defaults import install


@pytest.mark.parametrize("with_symlink", [False, True], ids=["regular-files", "symlink"])
def test_local_shared_sources_are_imported_as_project_sources(api, tmp_path, with_symlink):
    directory = tmp_path / "shared"
    directory.mkdir()
    package = directory / "1867_1면.zip"
    with ZipFile(package, "w") as archive:
        archive.writestr("1면.idml", b"PK synthetic-idml")
        archive.writestr("Links/photo.jpg", b"synthetic image")
    (directory / "ignore.txt").write_text("not a source")
    if with_symlink:
        try:
            (directory / "alias.zip").symlink_to(package)
        except OSError as error:
            if getattr(error, "winerror", None) == 1314:
                pytest.skip("Windows requires symlink privileges for this case")
            raise
    with api(shared_source_dir=directory) as (client, _):
        sources = result(client.get("/api/shared-sources"))
        assert len(sources) == 1 and sources[0]["name"] == package.name
        projects = [
            result(client.post("/api/projects", json={"name": name}), 201)["id"]
            for name in ("one", "two")
        ]
        first = result(
            client.post(f"/api/projects/{projects[0]}/shared-sources/{sources[0]['id']}"), 201
        )
        assert first["data"]["type"] == "source"
        assert first["project_id"] == projects[0]
        assert result(client.get(f"/api/projects/{projects[1]}/resources?kind=asset"))["total"] == 0
        second = result(
            client.post(f"/api/projects/{projects[1]}/shared-sources/{sources[0]['id']}"), 201
        )
        assert second["id"] != first["id"] and package.exists()
        assert (
            client.post(f"/api/projects/{projects[0]}/shared-sources/not-an-id").status_code == 404
        )


def test_install_shared_defaults_is_atomic_and_available_to_every_project(api, tmp_path):
    folder = tmp_path / "defaults"
    folder.mkdir()
    for page in range(1, 25):
        with ZipFile(folder / f"1867_{page:02}.idml", "w") as archive:
            archive.writestr("designmap.xml", f"<Document page='{page}'/>")
    with api() as (client, _):
        store = client.app.state.editorial.store
        assert install(folder, store) == 24
        assert install(folder, store) == 24
        sources = result(client.get("/api/shared-sources"))
        assert len(sources) == 24
        project = result(client.post("/api/projects", json={"name": "other"}), 201)["id"]
        response = client.post(f"/api/projects/{project}/shared-sources/{sources[0]['id']}")
        assert response.status_code == 201
        row = None
        with store.transaction() as db:
            row = db.execute(
                "SELECT entry FROM shared_sources WHERE id=?", (sources[0]["id"],)
            ).fetchone()
        store.path("shared-sources", row["entry"]).write_bytes(b"altered")
        assert (
            client.post(f"/api/projects/{project}/shared-sources/{sources[0]['id']}").status_code
            == 409
        )
        (folder / "1867_24.idml").unlink()
        with pytest.raises(ValueError):
            install(folder, store)
        assert len(result(client.get("/api/shared-sources"))) == 24
