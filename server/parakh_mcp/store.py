"""Prep packs as JSON files in one folder. Each write goes to a temporary file
first and then replaces the old one, so a crash never leaves half a pack. One
lock keeps two calls from changing the folder at once, and file work runs in a
thread so the server keeps answering."""

import asyncio
import os
import re
import tempfile
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

from pydantic import ValidationError

from .errors import INTERNAL, INVALID_INPUT, NOT_FOUND, TOO_LARGE, VERSION_CONFLICT, refuse
from .packs import PACK_ID, PrepPack

MAX_PACKS = 200
MAX_FILE_BYTES = 512_000
_ID = re.compile(PACK_ID)
LIST_HINT = "Call prep_list to see the ids that exist."


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class PrepStore:
    def __init__(
        self,
        root: Path,
        *,
        now: Callable[[], str] = _now,
        new_id: Callable[[], str] = lambda: uuid.uuid4().hex,
    ) -> None:
        self._root = root
        self._now = now
        self._new_id = new_id
        self._lock = asyncio.Lock()

    def _path(self, pack_id: str) -> Path:
        # The schema already checks the id. This second check means no other
        # caller can ever reach a path outside the folder.
        if not _ID.fullmatch(pack_id):
            refuse(
                INVALID_INPUT, "That is not a pack id.", f"Use an id of 32 lowercase letters and digits. {LIST_HINT}"
            )
        return self._root / f"{pack_id}.json"

    def _load(self, path: Path) -> PrepPack | None:
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                return None
            return PrepPack.model_validate_json(path.read_bytes())
        except (OSError, ValidationError, ValueError):
            return None

    def _read(self, pack_id: str) -> PrepPack:
        path = self._path(pack_id)
        if not path.exists():
            refuse(NOT_FOUND, f"No prep pack has the id {pack_id}.", LIST_HINT)
        pack = self._load(path)
        if pack is None:
            refuse(
                INTERNAL,
                "That pack's file is damaged or too large to read.",
                "Delete it with prep_delete and create it again.",
            )
        return pack

    def _write(self, pack: PrepPack) -> None:
        self._root.mkdir(parents=True, exist_ok=True)
        data = pack.model_dump_json(indent=2).encode("utf-8")
        if len(data) > MAX_FILE_BYTES:
            refuse(TOO_LARGE, "The pack is too large to save.", "Send fewer or shorter questions.")
        handle = tempfile.NamedTemporaryFile(dir=self._root, prefix=".tmp-", suffix=".json", delete=False)  # noqa: SIM115
        try:
            with handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(handle.name, self._path(pack.id))
        except BaseException:
            Path(handle.name).unlink(missing_ok=True)
            raise

    def _all(self) -> list[PrepPack]:
        if not self._root.exists():
            return []
        packs = [self._load(path) for path in self._root.glob("*.json") if _ID.fullmatch(path.stem)]
        return sorted((pack for pack in packs if pack), key=lambda pack: pack.updated_at, reverse=True)

    def _count(self) -> int:
        return sum(1 for path in self._root.glob("*.json") if _ID.fullmatch(path.stem)) if self._root.exists() else 0

    async def create(self, fields: dict) -> PrepPack:
        async with self._lock:
            if await asyncio.to_thread(self._count) >= MAX_PACKS:
                refuse(
                    TOO_LARGE, f"There are already {MAX_PACKS} prep packs.", "Delete old ones with prep_delete first."
                )
            stamp = self._now()
            pack = PrepPack(id=self._new_id(), version=1, created_at=stamp, updated_at=stamp, **fields)
            await asyncio.to_thread(self._write, pack)
            return pack

    async def list(self) -> list[PrepPack]:
        return await asyncio.to_thread(self._all)

    async def read(self, pack_id: str) -> PrepPack:
        return await asyncio.to_thread(self._read, pack_id)

    async def update(self, pack_id: str, expected_version: int, fields: dict) -> PrepPack:
        async with self._lock:
            current = await asyncio.to_thread(self._read, pack_id)
            if current.version != expected_version:
                refuse(
                    VERSION_CONFLICT,
                    f"The pack is at version {current.version}, not {expected_version}. Someone changed it since you read it.",
                    "Call prep_read, apply your change to what it returns, and send that version.",
                    retryable=True,
                )
            pack = current.model_copy(update={**fields, "version": current.version + 1, "updated_at": self._now()})
            await asyncio.to_thread(self._write, PrepPack.model_validate(pack.model_dump()))
            return pack

    async def delete(self, pack_id: str) -> PrepPack:
        async with self._lock:
            pack = await asyncio.to_thread(self._read, pack_id)
            await asyncio.to_thread(self._path(pack_id).unlink)
            return pack
