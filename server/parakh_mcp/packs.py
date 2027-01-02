"""What a prep pack is, and the rule that keeps it honest: a question is marked
as reported by candidates only when its sources came back from a search this
server ran. Anything else is a practice question. Pure, with no files or
network, so it is easy to test."""

import re
from datetime import date
from typing import Annotated, Literal
from urllib.parse import urlsplit, urlunsplit

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

# Control characters, zero-width spaces and the bidi overrides and isolates that
# can make text display in a different order than it is stored. Zero-width
# joiners stay, because Hindi and other Indian scripts need them.
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b\u202a-\u202e\u2066-\u2069\ufeff]")
PACK_ID = r"^[0-9a-f]{32}$"
MAX_QUESTIONS = 40
MAX_SOURCES = 5
MAX_FOCUS = 12

Company = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Role = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Round = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]
Summary = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1500)]
Focus = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Url = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)]
PackId = Annotated[str, Field(pattern=PACK_ID, description="The pack id that prep_create or prep_list returned.")]


def clean(text: str) -> str:
    """Hidden characters would let text hide or reorder what the dashboard shows."""
    return _CONTROL.sub("", text)


def normalize_url(raw: str) -> str | None:
    """The same page spelt two ways must count once. Only web addresses pass."""
    parts = urlsplit(raw.strip())
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        return None
    netloc = parts.hostname.lower() + (f":{parts.port}" if parts.port else "")
    return urlunsplit((parts.scheme.lower(), netloc, parts.path or "/", parts.query, ""))


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class QuestionIn(_Strict):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=400)] = Field(
        description="The question, in your own words."
    )
    topic: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = Field(
        default="", description="A short label such as SQL, system design or behavioural."
    )
    sources: list[Url] = Field(
        default_factory=list,
        max_length=MAX_SOURCES,
        description="Addresses from search_interview_reports that report this question. Leave empty for a practice question.",
    )


class Question(_Strict):
    text: str
    topic: str
    kind: Literal["reported", "practice"]
    sources: list[str]
    report_count: int


class PrepPack(_Strict):
    id: str
    version: int
    company: str
    role: str
    round: str
    interview_date: str | None
    summary: str
    focus_areas: list[str]
    questions: list[Question]
    created_at: str
    updated_at: str

    def brief(self) -> dict:
        """What prep_list shows: enough to pick one, without the questions."""
        return {
            "id": self.id,
            "company": self.company,
            "role": self.role,
            "round": self.round,
            "interview_date": self.interview_date,
            "version": self.version,
            "question_count": len(self.questions),
            "reported_count": sum(question.kind == "reported" for question in self.questions),
            "updated_at": self.updated_at,
        }


def ground(
    questions: list[QuestionIn], searched: set[str], already_stored: set[str]
) -> tuple[list[Question], list[str]]:
    """Keeps only sources a search returned (or the pack already had), and says
    what was dropped so the model can fix it."""
    grounded, warnings = [], []
    for number, question in enumerate(questions, start=1):
        kept: list[str] = []
        dropped = 0
        for raw in question.sources:
            url = normalize_url(raw)
            if url and (url in searched or url in already_stored):
                if url not in kept:
                    kept.append(url)
            else:
                dropped += 1
        if dropped:
            warnings.append(
                f"Question {number}: dropped {dropped} source(s) that no search_interview_reports call returned, "
                "so it is saved as a practice question. Search again and cite only the addresses it returns."
            )
        grounded.append(
            Question(
                text=clean(question.text),
                topic=clean(question.topic),
                kind="reported" if kept else "practice",
                sources=kept,
                report_count=len(kept),
            )
        )
    return grounded, warnings


def check_date(value: date | None) -> str | None:
    return value.isoformat() if value else None
