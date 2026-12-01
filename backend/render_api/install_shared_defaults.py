"""Install the locally prepared blank 1867 page IDMLs into the shared SQLite catalog."""

import argparse
import hashlib
import os
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from .config import MIB, Settings
from .editorial_store import Store
from .uploads import check_directory

MAX_FILE = 16 * MIB


def install(directory: Path, store: Store):
    directory = directory.resolve(strict=True)
    paths = []
    for page in range(1, 25):
        path = directory / f"1867_{page:02}.idml"
        if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_FILE:
            raise ValueError(f"기본 {page}면 파일이 없거나 크기 제한을 초과했습니다.")
        check_directory(path, 4096)
        try:
            with ZipFile(path) as archive:
                if "designmap.xml" not in archive.namelist():
                    raise ValueError(f"기본 {page}면은 IDML이 아닙니다.")
        except BadZipFile as error:
            raise ValueError(f"기본 {page}면을 읽을 수 없습니다.") from error
        paths.append(path)

    store.start()
    target_dir = store.path("shared-sources")
    target_dir.mkdir(parents=True, exist_ok=True)
    records = []
    for path in paths:
        data = path.read_bytes()
        if len(data) > MAX_FILE:
            raise ValueError("파일 크기가 제한을 초과했습니다.")
        sha = hashlib.sha256(data).hexdigest()
        key = hashlib.sha256(f"{path.name}\0{sha}".encode()).hexdigest()
        name = f"{key}.idml"
        target = store.path("shared-sources", name)
        try:
            with target.open("xb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
        except FileExistsError:
            if target.is_symlink() or hashlib.sha256(target.read_bytes()).hexdigest() != sha:
                raise ValueError("기존 공용 파일의 무결성을 확인하지 못했습니다.") from None
        records.append((key, path.name, name, len(data), sha))

    with store.transaction() as db:
        for record in records:
            db.execute(
                "INSERT INTO shared_sources (id,name,entry,size,sha256) VALUES (?,?,?,?,?) "
                "ON CONFLICT(name) DO UPDATE SET id=excluded.id,entry=excluded.entry,"
                "size=excluded.size,sha256=excluded.sha256",
                record,
            )
    return len(records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Folder containing 1867_01.idml .. 1867_24.idml")
    args = parser.parse_args()
    settings = Settings.from_env()
    count = install(args.input, Store(settings.data_dir / "editorial", settings.max_resources))
    print(f"공용 기본 지면 {count}개를 등록했습니다.")


if __name__ == "__main__":
    main()
