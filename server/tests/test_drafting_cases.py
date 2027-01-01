"""contract/drafting-cases.json holds the browser engine to what the server does
for details, skills, resume lines and forms (ADR 0028). Both replay the same scripted
model and must send it the same messages and give the same answer.

To rewrite it after a deliberate change: python tests/test_drafting_cases.py"""

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

from parakh.details import draft_details
from parakh.fake import ScriptedLlm, call_tool
from parakh.find_skills import find_skills
from parakh.forms import fill_form
from parakh.suggest import TOOL, suggest_line

CASES = Path(__file__).resolve().parents[2] / "contract" / "drafting-cases.json"

PROFILE = {
    "resumeText": "Asha Rao. asha@example.com. Backend engineer at Globex, Pune, since May 2019. "
    "Built 3 services in Node.js, Kafka and PostgreSQL. B.Tech Computer Science, COEP, 2015 to 2019, GPA 8.4.",
    "linkedinText": "Unit testing with Jest.",
    "linkedinUrl": "https://www.linkedin.com/in/asha",
    "skills": ["Kafka"],
    "preferences": {"locations": ["Pune"], "workModes": ["hybrid"], "noticePeriodDays": 30},
}


def _asks(*calls):
    replies = [call_tool(name, arguments)["tool_calls"][0] for name, arguments in calls]
    for number, call in enumerate(replies):
        call["id"] = f"call_{number}"
    return {"role": "assistant", "content": None, "tool_calls": replies}


def _school(**changes):
    values = {"school": "COEP", "degree": "B.Tech", "field": "Computer Science", "from": "08/2015", "to": "2019"}
    return ("save_education", {**values, "gpa": "8.4", **changes})


def _job(**changes):
    values = {"company": "Globex", "title": "Backend engineer", "location": "Pune", "from": "May 2019"}
    return ("save_experience", {**values, "to": "Present", "description": "Built 3 services.", **changes})


def _answer(text, question="Tell us about yourself"):
    return ("save_answer", {"question": question, "answer": text})


READ = _asks(("get_my_profile", {}))
DONE = {"role": "assistant", "content": "Saved."}

DETAILS = {
    "what the profile states is kept": {
        "replies": [
            READ,
            _asks(
                ("save_detail", {"field": "fullName", "value": " Asha Rao "}),
                ("save_detail", {"field": "city", "value": "Atlantis"}),
                ("save_detail", {"field": "salary", "value": "10"}),
                _school(),
                _school(degree="BE", gpa="9.9"),
                _school(school="MIT", field="", gpa=""),
                _school(school="", degree="", field="", gpa=""),
                _school(**{"from": "2001"}),
                _job(),
                _job(description="Built 40 services."),
                _job(title="Lead"),
                _answer("I am a backend engineer who has built 3 services in Node.js."),
                _answer("I have led a team of 12 people for many years."),
            ),
            _asks(_job(location="")),
            DONE,
        ],
    },
    "answers already written are refined": {
        "replies": [READ, _asks(_answer("I have built 7 services and like Kafka a lot.")), DONE],
        "answers": {
            "Tell us about yourself": " I built 7 services. ",
            "Not asked": "x",
            "Why should we hire you?": " ",
        },
    },
    "nothing drafted": {"replies": [DONE]},
    "the model fails": {"replies": [READ]},
    "no resume": {"replies": [], "profile": {}},
}

SKILLS = {
    "skills written in the profile are kept": {
        "replies": [
            READ,
            _asks(("save_skills", {"skills": ["Node.js", " kafka ", "Kafka", "Rust", "x" * 61, "Unit testing"]})),
        ]
    },
    "none are in the profile": {"replies": [READ, _asks(("save_skills", {"skills": ["Rust"]})), DONE]},
    "no list": {"replies": [DONE]},
    "the model fails": {"replies": [READ]},
    "no resume": {"replies": [], "profile": {"skills": ["Kafka"]}},
}


def _line(line, **more):
    return call_tool("resume_line", {"line": line, **more})


DONE_TEXT = "Ran our 2 payment services on Kubernetes at Globex"
SUGGESTIONS = {
    "a line for the named employer": {"replies": [_line(" Ran 2 services on k8s. ", employer="Globex")]},
    "an employer they did not name": {"replies": [_line("Ran services on Kubernetes.", employer="Initech")]},
    "no employer": {"replies": [_line("Ran services on Kubernetes.")]},
    "the skill is missing": {"replies": [_line("Ran services in the cloud.")]},
    "a number was added": {"replies": [_line("Ran 9 services on Kubernetes.")]},
    "empty": {"replies": [_line("  ")]},
    "too long": {"replies": [_line("Kubernetes " * 40)]},
    "no tool call": {"replies": [DONE]},
    "the line is not text": {"replies": [call_tool("resume_line", {"line": 5})]},
}


NOW = "2026-12-29T00:00:00.000Z"


def _field(number, label, kind="text", options=None, filled=False):
    return {"id": f"f{number}", "label": label, "type": kind, "options": options or [], "filled": filled}


FIELDS = [
    _field(1, "Full name *"),
    _field(2, "First Name (required)"),
    _field(3, "Last name"),
    _field(4, "Email address"),
    _field(5, "City", "select", ["Mumbai", "PUNE"]),
    _field(6, "City", "select", ["Mumbai", "Delhi"]),
    _field(7, "LinkedIn profile URL"),
    _field(8, "Notice period in days"),
    _field(9, "Notice period", "select", ["2 weeks", "1 month", "3 months"]),
    _field(10, "Notice period (weeks or months)"),
    _field(11, "Tell me about yourself?", "textarea"),
    _field(12, "Expected CTC"),
    _field(13, "Current salary:"),
    _field(14, "I agree to the terms", "checkbox"),
    _field(15, "Resume", "file"),
    _field(16, "Phone", filled=True),
    _field(17, "Do you need visa sponsorship?", "radio", ["Yes", "No"]),
    _field(18, "Why do you want to work here?", "textarea"),
    _field(19, "Years of experience with Kafka"),
    _field(20, "Favourite number", "number"),
]
FORM = {
    "details": {"fullName": "Asha Devi Rao", "email": "asha@example.com", "city": "Pune"},
    "answers": {
        "About you": "I am a backend engineer in Pune.",
        "Expected salary": "20",
        "Why do you want this job": "I like payments.",
    },
}


def _fill(*answers):
    return ("fill_application_form", {"answers": [{"id": key, "value": value} for key, value in answers]})


ROLES = ("calculate_experience", {"roles": [{"title": "Engineer", "start": "2019-05", "end": "present"}]})
FORMS = {
    "code alone": {"replies": [], "fields": FIELDS, **FORM},
    "the model writes what is left": {
        "replies": [
            _asks(("get_form_questions", {}), ("get_my_profile", {}), ("get_saved_answers", {}), ROLES),
            _asks(
                _fill(
                    ("f18", "Too short"),
                    ("f19", " 7.7 "),
                    ("f12", "30"),
                    ("f99", "x"),
                )
            ),
            _asks(_fill(("f18", "I have built 3 services and want to build payments here."))),
        ],
        "fields": FIELDS,
        "useAi": True,
        **FORM,
    },
    "their points frame the answer": {
        "replies": [
            _asks(("get_form_questions", {}), ("get_my_profile", {})),
            _asks(_fill(("f11", "At my last job I led 14 engineers who built payment services."))),
        ],
        "fields": [{**_field(11, "Tell me about yourself?", "textarea"), "points": "led 14 people"}],
        "useAi": True,
        **FORM,
    },
    "a number the profile does not have": {
        "replies": [_asks(_fill(("f19", "40"))), DONE],
        "fields": [_field(19, "Years of experience with Kafka")],
        "useAi": True,
    },
    "only real bank and PAN questions are the person's own": {
        "replies": [
            _asks(
                _fill(
                    ("f21", "I have built 3 banking services in Node.js."),
                    ("f22", "I am happy to travel anywhere."),
                    ("f23", "Some bank"),
                    ("f24", "ABCDE"),
                )
            )
        ],
        "fields": [
            _field(21, "Describe your banking domain experience", "textarea"),
            _field(22, "Can you travel PAN India?", "textarea"),
            _field(23, "Bank name", "textarea"),
            _field(24, "PAN", "textarea"),
        ],
        "useAi": True,
        **FORM,
    },
    "the model fails": {"replies": [], "fields": [_field(1, "Email"), _field(18, "Why us?")], "useAi": True, **FORM},
    "no profile": {"replies": [], "fields": [_field(8, "Notice period in days")], "profile": {}},
}


class Recorder(ScriptedLlm):
    """Also keeps the tools offered."""

    def __init__(self, replies):
        super().__init__(replies)
        self.offered: list = []

    async def chat(self, messages: list, tools: list) -> dict:
        self.offered = tools
        return await super().chat(messages, tools)


def _read(message):
    """A tool's answer as data, so that spacing does not count."""
    return {**message, "content": json.loads(message["content"])} if message["role"] == "tool" else message


def _run(case, work):
    model = Recorder(case["replies"])
    try:
        outcome = {"result": asyncio.run(work(model))}
    except Exception as error:
        outcome = {"error": str(error)}
    sent = [[_read(message) for message in call] for call in model.calls]
    return {**case, "tools": model.offered, "sent": sent, **outcome}


def _details(case):
    profile = case.get("profile", PROFILE)
    return _run(case, lambda llm: draft_details(profile=profile, llm=llm, answers=case.get("answers", {})))


def _skills(case):
    return _run(case, lambda llm: find_skills(profile=case.get("profile", PROFILE), llm=llm))


def _suggestion(case):
    return _run(case, lambda llm: suggest_line(skill="Kubernetes", done=DONE_TEXT, llm=llm))


def _form(case):
    return _run(
        case,
        lambda llm: fill_form(
            fields=case["fields"],
            profile=case.get("profile", PROFILE),
            details=case.get("details", {}),
            answers=case.get("answers", {}),
            make_llm=lambda: llm,
            now=lambda: datetime.fromisoformat(NOW).astimezone(UTC),
            use_ai=case.get("useAi", False),
        ),
    )


def build():
    return {
        "profile": PROFILE,
        "skill": "Kubernetes",
        "done": DONE_TEXT,
        "lineTool": TOOL,
        "now": NOW,
        "forms": {name: _form(case) for name, case in FORMS.items()},
        "details": {name: _details(case) for name, case in DETAILS.items()},
        "skills": {name: _skills(case) for name, case in SKILLS.items()},
        "suggestions": {name: _suggestion(case) for name, case in SUGGESTIONS.items()},
    }


def test_the_cases_match_what_the_server_does():
    assert json.loads(CASES.read_text(encoding="utf-8")) == json.loads(json.dumps(build()))


if __name__ == "__main__":
    CASES.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
