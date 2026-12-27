"""The parts that are passed in, so each can be swapped or faked. main.py
chooses the real ones. Nothing else in the package creates them."""

from typing import Protocol


class LanguageModel(Protocol):
    async def chat(self, messages: list, tools: list) -> dict: ...


class JobStore(Protocol):
    def save(self, job: dict) -> None: ...

    def get(self, job_id: str) -> dict | None: ...

    def delete_finished_before(self, cutoff: float) -> None: ...


class WorkQueue(Protocol):
    """asyncio.Queue fits this as it is."""

    def put_nowait(self, item: tuple) -> None: ...

    async def get(self) -> tuple: ...
