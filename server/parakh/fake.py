"""A scripted stand in for the model, for the tests and for --fake. It replays
fixed replies about the sample job and records what it was sent."""

import copy
import json

SAMPLE_PAGE = {
    "title": "Sample job",
    "url": "",
    "text": "Senior Backend Engineer at Acme, Bengaluru. We need 5+ years of experience. Strong Node.js and TypeScript required. "
    "Experience with Kubernetes is a plus. Hybrid role. Notice period up to 30 days.",
}
SAMPLE_PROFILE = {
    "resumeText": "Backend engineer. Built services in Node.js and PostgreSQL. Deployed on AWS with Docker.",
    "skills": ["JavaScript", "Node", "SQL"],
    "preferences": {"locations": ["Bangalore"], "workModes": ["hybrid", "remote"], "noticePeriodDays": 60},
}
SAMPLE_SCORE = 40


def call_tool(name: str, arguments: dict, reason: str | None = None) -> dict:
    if reason:
        arguments = {"reason": reason, **arguments}
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [
            {"id": f"call_{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(arguments)}}
        ],
    }


def sample_replies() -> list[dict]:
    required = "Strong Node.js and TypeScript required"
    return [
        call_tool("get_job_page", {}, "I need to read the job before I can judge it."),
        call_tool("get_my_profile", {}, "I need your skills and preferences to compare with the job."),
        call_tool(
            "match_skills",
            {
                "jobTitle": "Senior Backend Engineer",
                "company": "Acme",
                "skills": [
                    {"skill": "Node.js", "evidence": required},
                    {"skill": "TypeScript", "evidence": required},
                    {
                        "skill": "Kubernetes",
                        "evidence": "Experience with Kubernetes is a plus",
                        "importance": "preferred",
                    },
                    {"skill": "Rust", "evidence": "Rust is required for this role"},
                ],
            },
            "The job names its skills, so I can compare them with yours.",
        ),
        call_tool(
            "calculate_experience",
            {"roles": [{"start": "2018-01", "end": "2023-12"}]},
            "The job asks for 5 years, so I need your total.",
        ),
        call_tool(
            "check_dealbreakers",
            {
                "experience": {"minYears": 5, "evidence": "We need 5+ years of experience"},
                "noticePeriod": {"maxDays": 30, "evidence": "Notice period up to 30 days"},
            },
            "The job sets a minimum experience and a notice period, so I am checking both.",
        ),
        {"role": "assistant", "content": "Scripted reply: score 100. This is wrong on purpose."},
    ]


class ScriptedLlm:
    def __init__(self, replies: list[dict]) -> None:
        self.calls: list[list] = []
        self._replies = list(replies)

    async def chat(self, messages: list, tools: list) -> dict:
        self.calls.append(copy.deepcopy(messages))
        if not self._replies:
            raise RuntimeError("Script ran out of replies")
        return self._replies.pop(0)
