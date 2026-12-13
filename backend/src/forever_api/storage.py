"""Where uploaded files' bytes live (#14). Postgres keeps what a file is and
who may see it (the `files` table); a FileStore keeps only bytes, by file id.

R2 on Workers (worker.py adapts the FILES binding), a directory at home or in
local runs (FILES_DIR), and memory in tests. Routes never know which.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol


@dataclass(frozen=True)
class StoredFile:
    data: bytes
    content_type: str


class FileStore(Protocol):
    async def put(self, key: str, data: bytes, content_type: str) -> None: ...
    async def get(self, key: str) -> StoredFile | None: ...
    async def delete(self, key: str) -> None: ...


class MemoryFileStore:
    """For tests: bytes in a dict."""

    def __init__(self) -> None:
        self.objects: dict[str, StoredFile] = {}

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = StoredFile(data, content_type)

    async def get(self, key: str) -> StoredFile | None:
        return self.objects.get(key)

    async def delete(self, key: str) -> None:
        self.objects.pop(key, None)


class DirFileStore:
    """For a plain process: one file per key, its type beside it. Keys are
    server-made ids, never client file names."""

    def __init__(self, root: str) -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        if not key.replace("-", "").isalnum():
            raise ValueError("storage keys are ids")
        return self.root / key

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        self._path(key).write_bytes(data)
        self._path(key).with_suffix(".type").write_text(content_type)

    async def get(self, key: str) -> StoredFile | None:
        path = self._path(key)
        if not path.exists():
            return None
        return StoredFile(path.read_bytes(), path.with_suffix(".type").read_text())

    async def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)
        self._path(key).with_suffix(".type").unlink(missing_ok=True)
