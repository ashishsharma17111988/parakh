"""The HTTP API the extension talks to. It is the only thing the two share, and
README.md describes it. It is meant for this computer only."""

import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr
from starlette.middleware.base import RequestResponseEndpoint
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .connection import ConnectionCheckError, check_model
from .details import DetailsError, draft_details
from .find_skills import SkillsError, find_skills
from .forms import fill_form
from .jobs import Jobs, QueueFull
from .llm import LlmError
from .ollama import installed_models
from .ports import JobStore, LanguageModel, WorkQueue
from .privacy import where
from .review import LEAST_CALLS, MOST_CALLS, USUAL_CALLS, run_review
from .suggest import SuggestionError, suggest_line

log = logging.getLogger("parakh")

MODEL_ERRORS = (LlmError, ConnectionCheckError, DetailsError, SkillsError, SuggestionError)


class Page(BaseModel):
    title: str = Field("", max_length=500)
    url: str = Field("", max_length=2000)
    text: str = Field(min_length=1, max_length=100_000)
    # Skill names the extension's quick check found in the text.
    spotted: list[Annotated[str, Field(max_length=60)]] = Field([], max_length=100)


class ModelChoice(BaseModel):
    """The model picked in the extension's settings. Without one, .env decides."""

    provider: Literal["openai", "claude", "grok", "gemini", "openrouter", "ollama", "compatible"]
    model: str = Field("", max_length=200)
    apiKey: SecretStr = SecretStr("")  # never logged or shown
    baseUrl: str = Field("", max_length=500)


class ConnectionRequest(BaseModel):
    model: ModelChoice | None = None


class SuggestionRequest(BaseModel):
    model: ModelChoice | None = None
    skill: str = Field(min_length=1, max_length=60)
    done: str = Field(min_length=10, max_length=500)


class DetailsRequest(BaseModel):
    model: ModelChoice | None = None
    profile: dict
    answers: dict[str, str] = {}


class SkillsRequest(BaseModel):
    model: ModelChoice | None = None
    profile: dict


# A list of schools or fields of study can run past a thousand.
MAX_OPTIONS = 2000


class FormField(BaseModel):
    id: str = Field(max_length=20)
    label: str = Field("", max_length=200)
    type: str = Field(max_length=30)
    options: list[str] = Field([], max_length=MAX_OPTIONS)
    required: bool = False
    filled: bool = False
    points: str = Field("", max_length=800)  # what the person wrote in Parakh's box


class FormRequest(BaseModel):
    model: ModelChoice | None = None
    fields: list[FormField] = Field(min_length=1, max_length=100)
    profile: dict
    details: dict[str, str] = {}
    answers: dict[str, str] = {}
    useAi: bool = False  # the person pressed Draft with AI


class ReviewRequest(BaseModel):
    page: Page
    profile: dict
    model: ModelChoice | None = None
    maxCalls: int = Field(USUAL_CALLS, ge=LEAST_CALLS, le=MOST_CALLS)


def _only_the_extension(request: Request) -> None:
    """A web page you visit can also reach 127.0.0.1. Browsers name the sender
    in Origin, so anything that is not an extension or a local tool is refused."""
    origin = request.headers.get("origin")
    if origin is not None and not origin.startswith("chrome-extension://"):
        raise HTTPException(403, "Only the Parakh extension may call this server.")


def create_app(  # noqa: C901 (every route lives inside)
    *,
    llm_factory: Callable[..., LanguageModel],
    store: JobStore,
    queue: WorkQueue,
    workers: int = 2,
    clock: Callable[[], float] = time.monotonic,
    list_ollama: Callable[[], Awaitable[list[str]]] = installed_models,
) -> FastAPI:
    """llm_factory(choice) gives the model for one request."""

    def llm_for(choice: ModelChoice | None) -> LanguageModel:
        if choice is None:
            return llm_factory()
        try:
            return llm_factory({**choice.model_dump(), "apiKey": choice.apiKey.get_secret_value()})
        except ValueError as error:  # an incomplete or unsafe choice
            raise HTTPException(502, str(error)) from None

    async def run(
        page: dict, profile: dict, llm: LanguageModel, max_calls: int, on_step: Callable[[dict], None]
    ) -> dict:
        return await run_review(page=page, profile=profile, llm=llm, max_calls=max_calls, on_step=on_step)

    jobs = Jobs(run, store=store, queue=queue, workers=workers, clock=clock)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        jobs.start()
        yield
        await jobs.stop()

    app = FastAPI(title="Parakh", lifespan=lifespan, dependencies=[Depends(_only_the_extension)])
    # A hostile site can point its own name at 127.0.0.1. Its Host header gives it away.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

    # The stock answer repeats what was sent, which can be a key or a resume.
    @app.exception_handler(RequestValidationError)
    async def refuse(_request: Request, error: RequestValidationError) -> JSONResponse:
        problems = [{key: problem[key] for key in ("type", "loc", "msg")} for problem in error.errors()]
        return JSONResponse({"detail": problems}, status_code=422)

    # The model or its answer was no good. The message is written for the person.
    async def bad_answer(_request: Request, error: Exception) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, status_code=502)

    for kind in MODEL_ERRORS:
        app.add_exception_handler(kind, bad_answer)

    # The stock log of a crash carries the error's message, which can quote the data.
    @app.middleware("http")
    async def hide_crash(request: Request, call_next: RequestResponseEndpoint) -> Response:
        try:
            return await call_next(request)
        except Exception as error:
            log.error("Request failed: %s", where(error))
            return JSONResponse({"detail": "Something went wrong on the server."}, status_code=500)

    @app.post("/reviews", status_code=202)
    async def add_review(body: ReviewRequest) -> dict:
        try:
            return {"id": jobs.add(body.page.model_dump(), body.profile, llm_for(body.model), body.maxCalls)}
        except QueueFull:
            raise HTTPException(429, "Too many reviews are waiting. Try again in a minute.") from None

    # One short call, so it is answered directly rather than queued.
    @app.post("/suggestions")
    async def add_suggestion(body: SuggestionRequest) -> dict:
        return await suggest_line(skill=body.skill, done=body.done, llm=llm_for(body.model))

    # A few model calls with tool calls. The person is waiting on the page, so it is answered directly.
    @app.post("/details")
    async def add_details(body: DetailsRequest) -> dict:
        return await draft_details(profile=body.profile, llm=llm_for(body.model), answers=body.answers)

    @app.post("/skills")
    async def add_skills(body: SkillsRequest) -> dict:
        return await find_skills(profile=body.profile, llm=llm_for(body.model))

    # The model is made only if the person asked for it and a written question is left.
    @app.post("/forms")
    async def plan_form(body: FormRequest) -> dict:
        def make_llm() -> LanguageModel:
            try:
                return llm_for(body.model)
            except HTTPException as error:
                raise LlmError(error.detail) from None

        return await fill_form(
            fields=[field.model_dump() for field in body.fields],
            profile=body.profile,
            details=body.details,
            answers=body.answers,
            make_llm=make_llm,
            now=lambda: datetime.now(UTC),
            use_ai=body.useAi,
        )

    @app.post("/connection")
    async def test_connection(body: ConnectionRequest) -> dict:
        await check_model(llm_for(body.model))
        return {"ok": True}

    @app.get("/ollama/models")
    async def ollama_models() -> dict:
        return {"models": await list_ollama()}

    @app.get("/reviews/{job_id}")
    async def get_review(job_id: str) -> dict:
        job = jobs.get(job_id)
        if job is None:
            raise HTTPException(404, "No such review. It may be older than ten minutes, or the server restarted.")
        return job

    @app.delete("/reviews/{job_id}")
    async def cancel_review(job_id: str) -> dict:
        if not jobs.cancel(job_id):
            raise HTTPException(404, "No review is running with that id.")
        return {"status": "cancelled"}

    return app
