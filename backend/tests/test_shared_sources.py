from zipfile import ZipFile

from test_editorial import result


def test_local_shared_sources_are_imported_as_project_sources(api, tmp_path):
    directory = tmp_path / "shared"
    directory.mkdir()
    package = directory / "1867_1면.zip"
    with ZipFile(package, "w") as archive:
        archive.writestr("1면.idml", b"PK synthetic-idml")
        archive.writestr("Links/photo.jpg", b"synthetic image")
    (directory / "ignore.txt").write_text("not a source")
    (directory / "alias.zip").symlink_to(package)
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
