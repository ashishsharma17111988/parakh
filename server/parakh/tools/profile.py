"""The profile the extension sends with a review: resume, skills, preferences."""

MAX_RESUME_CHARS = 20_000
MAX_LINKEDIN_CHARS = 20_000
NEEDS_RESUME = "Save your resume first."

NO_PROFILE_ERROR = "No resume is saved yet. Ask the user to open Parakh settings and add their resume, then try again."


def _clean(values: object) -> list[str]:
    if not isinstance(values, list):
        return []
    return list(dict.fromkeys(value.strip() for value in values if isinstance(value, str) and value.strip()))


def _text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def profile_text(profile: dict) -> str:
    """Everything the person wrote about themselves, which facts are checked against."""
    return f"{profile['resumeText']}\n{profile['linkedinText']}"


def normalize_profile(raw: object) -> dict | None:
    """Returns a tidy profile, or None when there is nothing to compare with."""
    if not isinstance(raw, dict):
        return None
    resume = _text(raw.get("resumeText"))
    linkedin = _text(raw.get("linkedinText"))[:MAX_LINKEDIN_CHARS]
    skills = _clean(raw.get("skills"))
    if not resume and not linkedin and not skills:
        return None

    preferences = raw.get("preferences") or {}
    notice = preferences.get("noticePeriodDays")
    return {
        "resumeText": resume,
        "linkedinText": linkedin,
        "skills": skills,
        "preferences": {
            "locations": _clean(preferences.get("locations")),
            "workModes": [mode.lower() for mode in _clean(preferences.get("workModes"))],
            "noticePeriodDays": notice if type(notice) is int and notice >= 0 else None,
        },
    }
