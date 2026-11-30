from pathlib import Path

import pytest

from render_api.config import ROOT, Settings


def test_upload_limits_default_and_environment_overrides(monkeypatch):
    values = {
        "IDML_API_MAX_UPLOAD_BYTES": ("max_upload_bytes", 2 * 1024**3),
        "IDML_API_MAX_UNPACKED_BYTES": ("max_unpacked_bytes", 8 * 1024**3),
        "IDML_API_MAX_UNPACKED_FILE_BYTES": ("max_unpacked_file_bytes", 2 * 1024**3),
        "IDML_API_UPLOAD_TIMEOUT": ("upload_timeout_seconds", 900),
    }
    for variable in values:
        monkeypatch.delenv(variable, raising=False)
    defaults = Settings.from_env()
    for variable, (field, expected) in values.items():
        assert getattr(defaults, field) == expected
        monkeypatch.setenv(variable, "123")
    configured = Settings.from_env()
    for field, _ in values.values():
        assert getattr(configured, field) == 123


@pytest.mark.parametrize(
    "variable,value",
    [
        ("IDML_API_MAX_UPLOAD_BYTES", "0"),
        ("IDML_API_MAX_UNPACKED_BYTES", "-1"),
        ("IDML_API_MAX_UNPACKED_FILE_BYTES", "0"),
        ("IDML_API_UPLOAD_TIMEOUT", "3601"),
    ],
)
def test_invalid_upload_environment_limits(monkeypatch, variable, value):
    monkeypatch.setenv(variable, value)
    with pytest.raises(ValueError):
        Settings.from_env()


@pytest.mark.parametrize("working_directory", ["backend", "tmp"])
def test_settings_keep_repository_paths_when_working_directory_changes(
    monkeypatch, tmp_path, working_directory
):
    monkeypatch.chdir(ROOT / "backend" if working_directory == "backend" else tmp_path)
    values = {
        "IDML_RENDER_BIN": "target/debug/idml-render.exe",
        "DESIGNCRAFT_CLI_BIN": "target/debug/designcraft-cli.exe",
        "IDML_API_DATA_DIR": "tmp/editorial-api",
        "IDML_FONT_DIR": "test/fonts",
        "IDML_EDITORIAL_POLICY": "corpus/editorial-rules.txt",
        "IDML_API_FINAL_DIR": "test/output/web-editorial",
    }
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    settings = Settings.from_env()
    for field, variable in {
        "renderer": "IDML_RENDER_BIN",
        "cli": "DESIGNCRAFT_CLI_BIN",
        "data_dir": "IDML_API_DATA_DIR",
        "font_dir": "IDML_FONT_DIR",
        "policy_path": "IDML_EDITORIAL_POLICY",
        "final_dir": "IDML_API_FINAL_DIR",
    }.items():
        assert getattr(settings, field) == ROOT / Path(values[variable])
