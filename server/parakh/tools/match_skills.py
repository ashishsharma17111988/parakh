"""The match score lives here, not in the model (ADR 0004). The model lists the
skills with a quote for each. Every quote is checked against the page text, then
the verified skills are compared with the profile."""

import math
from collections.abc import Callable, Sequence
from typing import TYPE_CHECKING

from .profile import NO_PROFILE_ERROR, profile_text
from .related import sources_of
from .result import fail, ok
from .skills import canonical_skill, is_known_skill, names_used, searchable_forms, skill_forms
from .text import contains_term, text_norm, verify_evidence

# "unstated" is a skill the model left out, so nothing says how much the job wants it.
WEIGHTS = {"required": 2, "preferred": 1, "unstated": 1}
MAX_QUOTE_CHARS = 120

# Words that lengthen a skill's name without making it another skill.
FILLER = {"framework", "programming", "language", "development", "experience", "skill", "skills", "tool", "tools"}

_STRING = {"type": "string", "maxLength": 200}
PARAMETERS = {
    "type": "object",
    "required": ["skills"],
    "additionalProperties": False,
    "properties": {
        "jobTitle": {**_STRING, "description": "The job title, copied exactly from the job text."},
        "company": {**_STRING, "description": "The hiring company, copied exactly from the job text."},
        "skills": {
            "type": "array",
            "minItems": 1,
            "maxItems": 40,
            "description": "The skills and tools the job asks for.",
            "items": {
                "type": "object",
                "required": ["skill", "evidence"],
                "additionalProperties": False,
                "properties": {
                    "skill": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 60,
                        "description": "One skill or tool, for example Node.js.",
                    },
                    "evidence": {
                        "type": "string",
                        "minLength": 8,
                        "maxLength": 300,
                        "description": "A short quote copied word for word from the job text. It must contain the skill's name.",
                    },
                    "relatedTo": {
                        "type": "string",
                        "maxLength": 60,
                        "description": "Only for a skill the profile does not name but clearly shows, for example RAG for machine learning. Give that skill or experience exactly as the profile writes it.",
                    },
                    "importance": {
                        "type": "string",
                        "enum": ["required", "preferred"],
                        "description": "required for must haves (the default), preferred for nice to haves.",
                    },
                },
            },
        },
    },
}


def _dedupe(items: list[dict]) -> list[dict]:
    """If the model lists a skill twice, keep one entry and let "required" win."""
    by_key = {}
    for item in items:
        key = canonical_skill(item["skill"])[0]
        if key not in by_key or item.get("importance", "required") == "required":
            by_key[key] = item
    return list(by_key.values())


def _found_in_profile(skill: str, profile: dict, resume_norm: str) -> str | None:
    """ "profile skills" means only the skills list names it, so the resume does not show it."""
    if any(contains_term(resume_norm, form) for form in searchable_forms(skill)):
        return "resume or profile text"
    key = canonical_skill(skill)[0]
    if any(canonical_skill(own)[0] == key for own in profile["skills"]):
        return "profile skills"
    return None


def _hint(item: dict, profile: dict, resume_norm: str) -> str | None:
    """What in the profile suggests the person has a skill they did not name."""
    for source in [item.get("relatedTo", "").strip(), *sources_of(item["skill"])]:
        if source and _found_in_profile(source, profile, resume_norm):
            return source
    return None


def _bad_quote(page_text: str, item: dict) -> str | None:
    problem = verify_evidence(page_text, item["evidence"])
    if problem:
        return problem
    evidence_norm = text_norm(item["evidence"])
    if any(contains_term(evidence_norm, form) for form in skill_forms(item["skill"])):
        return None
    return "The quote does not mention this skill."


def _classify(item: dict, page_text: str, profile: dict, resume_norm: str, *, quoted: bool = False) -> dict:
    """quoted: code cut the evidence from the page itself, so it needs no check."""
    _, label, forms = canonical_skill(item["skill"])
    asked_as = names_used(page_text, forms, label)
    base = {
        "skill": label,
        **({"askedAs": asked_as} if asked_as else {}),
        "importance": item.get("importance", "required"),
        "evidence": item["evidence"].strip(),
    }

    if not quoted and (problem := _bad_quote(page_text, item)):
        return {**base, "status": "unverified", "reason": problem}

    via = _found_in_profile(item["skill"], profile, resume_norm)
    if via:
        return {**base, "status": "matched", "via": via}
    # A hint for the person to confirm. It never counts towards the score.
    if related := _hint(item, profile, resume_norm):
        return {**base, "status": "missing", "relatedTo": related}
    return {**base, "status": "missing"}


def _same_skill_key(name: str) -> str:
    """ "Spring Boot framework" and "Java 17" are Spring Boot and Java."""
    # A known name is not cut down: "software development life cycle" is one.
    if is_known_skill(name):
        return canonical_skill(name)[0]
    words = [word for word in text_norm(name).split() if word not in FILLER and not word.isdigit()]
    return canonical_skill(" ".join(words) or name)[0]


def _line_naming(page_text: str, skill: str) -> str | None:
    forms = searchable_forms(skill)
    for line in page_text.splitlines():
        norm = text_norm(line)
        if any(contains_term(norm, form) for form in forms):
            return line.strip()[:MAX_QUOTE_CHARS]
    return None


def _left_out(
    spotted: Sequence[str], listed: list[dict], page_text: str, profile: dict, resume_norm: str
) -> list[dict]:
    """Skills the extension saw in the posting that the model did not list with a
    good quote. Without them a review shows less than the free quick check did."""
    seen = {_same_skill_key(item["skill"]) for item in listed}
    added = []
    for skill in spotted:
        key = _same_skill_key(skill)
        quote = None if key in seen else _line_naming(page_text, skill)
        if quote:
            seen.add(key)
            item = {"skill": skill, "evidence": quote, "importance": "unstated"}
            added.append(_classify(item, page_text, profile, resume_norm, quoted=True))
    return added


def _from_page(page_text: str, value: str) -> str:
    """Kept only when the words really are in the job text, like any other quote."""
    wanted = text_norm(value)
    return value.strip() if wanted and contains_term(text_norm(page_text), wanted) else ""


def match_skills_tool(
    profile: dict | None, state: "RunState", spotted: Sequence[str] = ()
) -> tuple[str, str, dict, Callable]:
    def run(arguments: dict) -> dict:
        if not state.page_text:
            return fail(
                "No job text has been read in this run. Call get_job_page first, then pass skills with quotes from it."
            )
        if profile is None:
            return fail(NO_PROFILE_ERROR)

        resume_norm = text_norm(profile_text(profile))
        checked = [_classify(item, state.page_text, profile, resume_norm) for item in _dedupe(arguments["skills"])]
        counted = [item for item in checked if item["status"] != "unverified"]
        counted += _left_out(spotted, counted, state.page_text, profile, resume_norm)
        kept = {_same_skill_key(item["skill"]) for item in counted}
        unverified = [
            item for item in checked if item["status"] == "unverified" and _same_skill_key(item["skill"]) not in kept
        ]

        if not counted:
            reasons = "; ".join(f"{item['skill']}: {item['reason']}" for item in unverified)
            return fail(
                f"None of the skills could be verified against the job text ({reasons}). Copy the exact words from the job text as the quote for each skill."
            )

        matched = [item for item in counted if item["status"] == "matched"]
        missing = [item for item in counted if item["status"] == "missing"]
        total = sum(WEIGHTS[item["importance"]] for item in counted)
        earned = sum(WEIGHTS[item["importance"]] for item in matched)
        score = math.floor(100 * earned / total + 0.5)

        state.match = {"score": score, "matched": len(matched), "missing": len(missing)}
        return ok(
            {
                "score": score,
                "posting": {
                    "title": _from_page(state.page_text, arguments.get("jobTitle", "")),
                    "company": _from_page(state.page_text, arguments.get("company", "")),
                },
                "basis": f"{earned} of {total} weighted points. Required skills count 2, preferred skills count 1. Skills Parakh found in the job text that were not listed count 1. Unverified skills are not counted.",
                "matched": matched,
                "missing": missing,
                "unverified": unverified,
                "note": "The score is a signal, not a verdict.",
            }
        )

    return (
        "match_skills",
        "Compare the skills a job asks for with the skills in the user's saved resume. Every skill needs a short quote from the job text "
        "as evidence, and the tool checks the quote is really in the job text. Returns the match score, matched skills, missing skills, "
        "and any skills it could not verify. The score comes from this tool only.",
        PARAMETERS,
        run,
    )


if TYPE_CHECKING:
    from . import RunState
