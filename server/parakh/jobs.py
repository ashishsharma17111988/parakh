"""The queue. A review takes several model calls, so a request only adds a job
and returns its id. A few workers run jobs, and the caller asks for progress.
Jobs live in memory only and are forgotten after a while: they hold a resume."""

import asyncio
import logging
import uuid
from collections.abc import Callable, Coroutine
from typing import Any

from .ports import JobStore, LanguageModel, WorkQueue
from .privacy import where

log = logging.getLogger("parakh")

KEEP_SECONDS = 600
FINISHED = ("done", "error", "step_limit", "cancelled")


class QueueFull(Exception):
    pass


class Jobs:
    def __init__(
        self,
        run: Callable[..., Coroutine[Any, Any, dict]],
        *,
        store: JobStore,
        queue: WorkQueue,
        workers: int,
        clock: Callable[[], float],
    ) -> None:
        """run(page, profile, llm, max_calls, on_step) is the coroutine that does one review."""
        self._run = run
        self._store = store
        self._queue = queue
        self._worker_count = workers
        self._clock = clock
        self._running: dict[str, asyncio.Task[dict]] = {}  # job id to its task, which only this process can cancel
        self._workers: list[asyncio.Task[None]] = []

    def start(self) -> None:
        self._workers = [asyncio.create_task(self._work()) for _ in range(self._worker_count)]

    async def stop(self) -> None:
        for task in [*self._workers, *self._running.values()]:
            task.cancel()
        await asyncio.gather(*self._workers, return_exceptions=True)

    def add(self, page: dict, profile: dict, llm: LanguageModel, max_calls: int) -> str:
        self._forget_old()
        job: dict = {
            "id": str(uuid.uuid4()),
            "status": "queued",
            "events": [],
            "match": None,
            "error": None,
            "finished_at": None,
        }
        try:
            self._queue.put_nowait((job["id"], page, profile, llm, max_calls))
        except asyncio.QueueFull:
            raise QueueFull from None
        self._store.save(job)
        return job["id"]

    def get(self, job_id: str) -> dict | None:
        self._forget_old()
        job = self._store.get(job_id)
        return job and {key: job[key] for key in ("id", "status", "events", "match", "error")}

    def cancel(self, job_id: str) -> bool:
        job = self._store.get(job_id)
        if job is None or job["status"] in FINISHED:
            return False
        self._update(job, status="cancelled", finished_at=self._clock())
        if job_id in self._running:
            self._running[job_id].cancel()
        return True

    def _update(self, job: dict, **fields: object) -> None:
        job.update(fields)
        self._store.save(job)

    def _forget_old(self) -> None:
        self._store.delete_finished_before(self._clock() - KEEP_SECONDS)

    async def _work(self) -> None:
        while True:
            job_id, page, profile, llm, max_calls = await self._queue.get()
            job = self._store.get(job_id)
            if job is None or job["status"] == "cancelled":
                continue
            self._update(job, status="running")
            task = self._running[job_id] = asyncio.create_task(
                self._run(
                    page,
                    profile,
                    llm,
                    max_calls,
                    lambda event, job=job: self._update(job, events=[*job["events"], event]),
                )
            )
            # wait() does not raise when the job is cancelled, so the worker lives on.
            await asyncio.wait([task])
            del self._running[job_id]
            if job["status"] == "cancelled":
                continue
            if error := task.exception():
                log.error("Review failed: %s", where(error))
                self._update(
                    job, status="error", error="The review stopped unexpectedly. Try again.", finished_at=self._clock()
                )
            else:
                result = task.result()
                self._update(
                    job,
                    status=result["status"],
                    match=result["match"],
                    error=result.get("error"),
                    finished_at=self._clock(),
                )
