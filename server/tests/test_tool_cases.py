"""contract/tool-cases.json holds the browser engine to these tools (ADR 0028).
It records what the model is told about each tool, the tables the tools use and
what they answer. The extension's tests must answer the same.

To rewrite it after a deliberate change: python tests/test_tool_cases.py"""

import json
from datetime import UTC, datetime
from pathlib import Path

from parakh.tools import RunState, create_tools
from parakh.tools.match_skills import FILLER, WEIGHTS
from parakh.tools.places import GROUPS as PLACE_GROUPS
from parakh.tools.profile import normalize_profile
from parakh.tools.related import FOLLOWS_FROM
from parakh.tools.skills import GROUPS as SKILL_GROUPS

CASES = Path(__file__).resolve().parents[2] / "contract" / "tool-cases.json"
NOW = datetime(2026, 1, 15, tzinfo=UTC)

PAGE_TEXT = """Senior Backend Engineer at Initech\r
We need 5 years of experience with JS, Node.js and PostgreSQL.\t
You will build REST APIs in Java 17 and the Spring Boot framework.\r


Nice to have: Kubernetes, machine learning, C++ and C#.
The role is hybrid, based in Bangalore. Immediate joiners, notice period up to 30 days.
Data pipelines 😀 with Kafka run every night."""

PROFILE = {
    "resumeText": "Asha Rao. 6 years building services with JavaScript, nodejs and Postgres. Used RAG and LangChain at work.",
    "linkedinText": "Backend developer. Unit testing with Jest.",
    "linkedinUrl": "https://www.linkedin.com/in/asha",
    "skills": ["Kafka", "Agile", " Kafka ", ""],
    "preferences": {"locations": ["Bengaluru", "Pune"], "workModes": ["Remote", "Hybrid"], "noticePeriodDays": 45},
}


def _skill(name, evidence, **more):
    return {"skill": name, "evidence": evidence, **more}


def _asks(field, value, evidence):
    return {field: value, "evidence": evidence}


MATCH = {
    "jobTitle": " Senior Backend Engineer ",
    "company": "Globex",
    "skills": [
        _skill("Node.js", "experience with JS, Node.js and PostgreSQL", importance="preferred"),
        _skill("nodejs", "experience with JS, Node.js and PostgreSQL"),
        _skill("Postgres", "Node.js and PostgreSQL."),
        _skill("Kubernetes", "Nice to have: Kubernetes", importance="preferred"),
        _skill("machine learning", "Kubernetes, machine learning, C++", importance="preferred"),
        _skill("Spring Boot framework", "the Spring Boot framework", relatedTo="nodejs"),
        _skill("Kafka", "with Kafka run every night"),
        _skill("Rust", "Rust is a must for this role"),
        _skill("Go", "We need 5 years of experience"),
        _skill("Java", "short"),
    ],
}

CHECKS = {
    "experience": _asks("minYears", 5, "We need 5 years of experience"),
    "location": _asks("places", ["Bangalore"], "based in Bangalore"),
    "workMode": _asks("mode", "hybrid", "The role is hybrid"),
    "noticePeriod": _asks("maxDays", 30, "notice period up to 30 days"),
}

ROLES = [
    {"title": "Engineer", "start": "2021-03", "end": "present"},
    {"start": "2019-06", "end": "2021-06"},
    {"start": "2015-01", "end": "2016-06"},
]


def _experience(*roles):
    return ["calculate_experience", {"roles": list(roles)}]


def _page(text=PAGE_TEXT, **more):
    return {"title": "Job", "url": "https://jobs.test/1", "text": text, **more}


SCENARIOS = {
    "a whole review": {
        "page": _page(spotted=["Java", "Spring Boot", "c++", "c#", "js", "aws"]),
        "profile": PROFILE,
        "calls": [
            ["get_job_page", {}],
            ["get_my_profile", {}],
            ["match_skills", MATCH],
            _experience(*ROLES),
            ["check_dealbreakers", CHECKS],
        ],
    },
    "too soon and nothing saved": {
        "page": _page("Too short to be a job."),
        "profile": {},
        "calls": [
            ["match_skills", MATCH],
            ["check_dealbreakers", CHECKS],
            ["check_dealbreakers", {}],
            ["get_job_page", {}],
            ["get_my_profile", {}],
        ],
    },
    "no profile": {
        "page": _page(),
        "profile": {"skills": []},
        "calls": [
            ["get_job_page", {}],
            ["match_skills", MATCH],
            ["check_dealbreakers", {"workMode": CHECKS["workMode"]}],
        ],
    },
    "experience not known yet": {
        "page": _page(),
        "profile": PROFILE,
        "calls": [["get_job_page", {}], ["check_dealbreakers", CHECKS], _experience()],
    },
    "bad role dates": {
        "page": _page(),
        "profile": PROFILE,
        "calls": [
            _experience({"title": "A", "start": "June 2019", "end": "present"}),
            _experience({"start": "1960-01", "end": "present"}),
            _experience({"start": "2019-01", "end": "2019-13"}),
            _experience({"start": "2020-05", "end": "2019-05"}),
            _experience({"start": "2020-05", "end": "2027-01"}),
        ],
    },
    "preferences not met or not saved": {
        "page": _page(),
        "profile": {
            "resumeText": "Java",
            "preferences": {"locations": ["Delhi"], "workModes": ["remote"], "noticePeriodDays": 90},
        },
        "calls": [
            ["get_job_page", {}],
            _experience({"start": "2024-01", "end": "2024-06"}),
            ["check_dealbreakers", CHECKS],
        ],
    },
    "no preferences": {
        "page": _page(),
        "profile": {"skills": ["Kafka"]},
        "calls": [
            ["get_job_page", {}],
            ["check_dealbreakers", {name: CHECKS[name] for name in ("location", "workMode", "noticePeriod")}],
            ["check_dealbreakers", {"location": _asks("places", ["Mars"], "not on the page at all")}],
            ["match_skills", {"skills": [_skill("Rust", "Rust is a must for this role")]}],
        ],
    },
}


def _tools(page, profile, state):
    return {
        tool.name: tool
        for tool in create_tools(page=page, profile=normalize_profile(profile), now=lambda: NOW, state=state)
    }


def build():
    scenarios = {}
    for name, scenario in SCENARIOS.items():
        state = RunState()
        tools = _tools(scenario["page"], scenario["profile"], state)
        results = [tools[tool].run(arguments) for tool, arguments in scenario["calls"]]
        scenarios[name] = {**scenario, "results": results, "match": state.match}
    return {
        "now": NOW.isoformat(),
        "tools": [
            {"name": tool.name, "description": tool.description, "parameters": tool.parameters}
            for tool in _tools(_page(), PROFILE, RunState()).values()
        ],
        "tables": {
            "weights": WEIGHTS,
            "filler": sorted(FILLER),
            "places": PLACE_GROUPS,
            "followsFrom": FOLLOWS_FROM,
            "skills": SKILL_GROUPS,
        },
        "scenarios": scenarios,
    }


def test_the_cases_match_what_the_tools_answer():
    assert json.loads(CASES.read_text(encoding="utf-8")) == json.loads(json.dumps(build()))


if __name__ == "__main__":
    CASES.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
