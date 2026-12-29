"""Skill names differ between a job post and a resume ("JS", "JavaScript"). Each
group lists names that mean the same thing. The first name is the one we show.
"go" has no other names here, since it collides with common words."""

import re

from .text import text_norm

GROUPS = [
    ["javascript", "js", "ecmascript", "es6"],
    ["typescript", "ts"],
    ["node.js", "node", "nodejs"],
    ["react", "reactjs", "react.js"],
    ["vue", "vuejs", "vue.js"],
    ["next.js", "nextjs"],
    ["express", "express.js", "expressjs"],
    ["c#", "csharp", "c sharp"],
    [".net", "dotnet", "dot net", ".net core", ".net framework"],
    ["asp.net", "asp.net core", "aspnet"],
    ["c++", "cpp"],
    ["golang", "go lang"],
    ["postgresql", "postgres", "psql"],
    ["mongodb", "mongo"],
    ["sql", "structured query language"],
    ["html", "html5"],
    ["css", "css3"],
    ["kubernetes", "k8s"],
    ["amazon web services", "aws"],
    ["google cloud platform", "gcp", "google cloud"],
    ["microsoft azure", "azure"],
    ["machine learning", "ml"],
    ["artificial intelligence", "ai"],
    ["generative ai", "gen ai", "genai"],
    ["retrieval augmented generation", "rag"],
    ["object oriented programming", "oop"],
    ["test driven development", "tdd"],
    ["sdlc", "software development life cycle", "software development lifecycle"],
    ["natural language processing", "nlp"],
    ["large language models", "llm", "llms"],
    ["ci/cd", "cicd", "ci cd", "continuous integration"],
    ["rest api", "rest", "restful", "restful api", "rest apis", "restful apis"],
    ["scikit-learn", "sklearn", "scikit learn"],
    ["power bi", "powerbi"],
]


def _squash(name: str) -> str:
    return re.sub(r"[^a-z0-9+#]+", "", str(name).lower())


_GROUP_BY_KEY = {_squash(name): group for group in GROUPS for name in group}


def canonical_skill(name: str) -> tuple[str, str, list[str]]:
    """Returns (stable key, display label, every name for the skill)."""
    group = _GROUP_BY_KEY.get(_squash(name))
    if group:
        return _squash(group[0]), group[0], group
    label = str(name).strip()
    return _squash(label), label, [label]


def skill_forms(name: str) -> list[str]:
    return [text_norm(form) for form in canonical_skill(name)[2]]


def searchable_forms(name: str) -> list[str]:
    """Very short forms such as "js" are skipped: they appear inside other words."""
    return [form for form in skill_forms(name) if len(form) >= 3 or re.search(r"[+#]", form)]


def is_known_skill(name: str) -> bool:
    return _squash(name) in _GROUP_BY_KEY


# Ordinary words that would match almost any posting.
_TOO_COMMON = {"rest", "express"}


def names_used(text: str, forms: list[str], label: str) -> list[str]:
    """The names a posting uses for one skill, as it writes them, when that is
    worth saying: another name than ours, or two of them. Otherwise nothing."""
    found: dict[str, str] = {}
    for form in forms:
        if (len(form) < 3 and not re.search(r"[+#]", form)) or form in _TOO_COMMON:
            continue
        for match in re.finditer(rf"(?<![a-z0-9+#]){re.escape(form)}(?![a-z0-9+#])", text, re.IGNORECASE):
            found.setdefault(_squash(match[0]), match[0])
    names = list(found.values())
    return names if len(names) > 1 or (names and _squash(names[0]) != _squash(label)) else []
