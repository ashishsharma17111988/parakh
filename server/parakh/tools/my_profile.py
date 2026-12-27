from collections.abc import Callable

from .profile import MAX_RESUME_CHARS, NO_PROFILE_ERROR
from .result import fail, ok


def get_my_profile_tool(profile: dict | None) -> tuple[str, str, dict, Callable]:
    def run(_arguments: dict) -> dict:
        if profile is None:
            return fail(NO_PROFILE_ERROR)
        resume = profile["resumeText"]
        return ok(
            {**profile, "resumeText": resume[:MAX_RESUME_CHARS], "resumeTruncated": len(resume) > MAX_RESUME_CHARS}
        )

    return (
        "get_my_profile",
        "Read the user's saved resume text, LinkedIn profile text (if they saved it), skills list and job preferences "
        "(locations, work modes, notice period). Call this to know what the user can do. It takes only the reason.",
        {"type": "object", "properties": {}, "additionalProperties": False},
        run,
    )
