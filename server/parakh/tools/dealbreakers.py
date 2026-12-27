"""Hard requirements are checked apart from skills, so that one missing must
have does not hide inside an average. Each needs a quote from the job text."""

from collections.abc import Callable
from typing import TYPE_CHECKING

from .places import same_place
from .profile import NO_PROFILE_ERROR
from .result import fail, ok
from .text import verify_evidence

_EVIDENCE = {
    "type": "string",
    "minLength": 8,
    "maxLength": 300,
    "description": "A short quote copied from the job text that states this requirement.",
}


def _requirement(description: str, field: str, schema: dict) -> dict:
    return {
        "type": "object",
        "required": [field, "evidence"],
        "additionalProperties": False,
        "description": description,
        "properties": {field: schema, "evidence": _EVIDENCE},
    }


PARAMETERS = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "experience": _requirement(
            "Minimum years of experience the job asks for.",
            "minYears",
            {"type": "number", "minimum": 0, "maximum": 60, "description": "Years, for example 5."},
        ),
        "location": _requirement(
            "Where the job is based.",
            "places",
            {
                "type": "array",
                "minItems": 1,
                "maxItems": 10,
                "items": {"type": "string", "maxLength": 80},
                "description": "Cities or regions named in the job.",
            },
        ),
        "workMode": _requirement(
            "Whether the job is remote, hybrid or onsite.",
            "mode",
            {"type": "string", "enum": ["remote", "hybrid", "onsite"], "description": "The work mode."},
        ),
        "noticePeriod": _requirement(
            "The longest notice period the job accepts.",
            "maxDays",
            {"type": "integer", "minimum": 0, "maximum": 365, "description": "Days, for example 60."},
        ),
    },
}


def _experience(asked: dict, profile: dict, years: float) -> tuple[str, str]:
    wanted = asked["minYears"]
    if years >= wanted:
        return "pass", f"You have {years:g} years and the job asks for {wanted:g}."
    return "fail", f"You have {years:g} years but the job asks for {wanted:g}."


def _location(asked: dict, profile: dict, years: float | None) -> tuple[str, str]:
    places, own = ", ".join(asked["places"]), profile["preferences"]["locations"]
    if not own:
        return "unknown", "No preferred locations are saved. Add them in Parakh settings to check this."
    if any(same_place(place, mine) for place in asked["places"] for mine in own):
        return "pass", f"The job is in {places}, which is one of your preferred places."
    return "fail", f"The job is in {places}. Your preferred places are {', '.join(own)}."


def _work_mode(asked: dict, profile: dict, years: float | None) -> tuple[str, str]:
    mode, own = asked["mode"], profile["preferences"]["workModes"]
    if not own:
        return "unknown", "No work modes are saved. Add them in Parakh settings to check this."
    if mode in own:
        return "pass", f"The job is {mode}, which you accept."
    return "fail", f"The job is {mode}. You accept {', '.join(own)}."


def _notice_period(asked: dict, profile: dict, years: float | None) -> tuple[str, str]:
    limit, own = asked["maxDays"], profile["preferences"]["noticePeriodDays"]
    if own is None:
        return "unknown", "Your notice period is not saved. Add it in Parakh settings to check this."
    if own <= limit:
        return "pass", f"Your notice period is {own} days and the job accepts up to {limit}."
    return "fail", f"Your notice period is {own} days but the job accepts up to {limit}."


CHECKS: dict[str, Callable[..., tuple[str, str]]] = {
    "experience": _experience,
    "location": _location,
    "workMode": _work_mode,
    "noticePeriod": _notice_period,
}


def check_dealbreakers_tool(profile: dict | None, state: "RunState") -> tuple[str, str, dict, Callable]:
    def run(arguments: dict) -> dict:
        asked = [name for name in CHECKS if name in arguments]
        if not asked:
            return fail(
                "Pass at least one of experience, location, workMode or noticePeriod, each with a quote from the job text."
            )
        if not state.page_text:
            return fail("No job text has been read in this run. Call get_job_page first.")
        if "experience" in arguments and state.experience_years is None:
            return fail(
                "Your years of experience are not known yet. Call calculate_experience first, then check experience."
            )
        if profile is None:
            return fail(NO_PROFILE_ERROR)

        results = []
        for name in asked:
            problem = verify_evidence(state.page_text, arguments[name]["evidence"])
            if problem:
                status, detail = "unverified", f"{problem} This requirement was not checked."
            else:
                status, detail = CHECKS[name](arguments[name], profile, state.experience_years)
            results.append({"check": name, "status": status, "detail": detail})
        return ok({"allClear": all(item["status"] != "fail" for item in results), "results": results})

    return (
        "check_dealbreakers",
        "Check hard requirements from the job (years of experience, location, work mode, notice period) against the user's profile and "
        "preferences. Pass only the requirements the job states, each with a quote from the job text. Call calculate_experience first if you pass experience.",
        PARAMETERS,
        run,
    )


if TYPE_CHECKING:
    from . import RunState
