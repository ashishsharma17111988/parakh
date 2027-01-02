"""A scripted stand in for the model in a prep run, for the tests and --fake.
Unlike the review script, it reads the tool results it gets back: the search
addresses go into the pack, the pack's id goes to the dashboard, and an error
ends the run with what the error said."""

import copy
import json

from .fake import call_tool

PREP_PAGE = {
    "title": "Senior Data Engineer, Zomato",
    "url": "",
    "text": "Senior Data Engineer at Zomato, Gurugram. You will build the pipelines behind order and delivery data. "
    "Strong SQL and Python required. Hands on experience with Apache Spark required. "
    "Experience with Kafka streaming is a plus. You will schedule jobs with Airflow on AWS. "
    "4+ years of experience in data engineering.",
}
PREP_PROFILE = {
    "resumeText": "Data engineer with 5 years of experience. Built batch pipelines in Python and SQL, "
    "scheduled with Airflow on AWS. Modelled a warehouse in Redshift.",
    "skills": ["Python", "SQL", "Airflow", "AWS"],
    "preferences": {"locations": ["Gurugram"], "workModes": ["hybrid"], "noticePeriodDays": 30},
}
# A source no search returned, so the server must save its question as practice.
MADE_UP_SOURCE = "https://example.com/made-up-zomato-report"


def _results(messages: list) -> dict[str, dict]:
    """The latest result of each tool, by name."""
    names = {
        call["id"]: call["function"]["name"]
        for message in messages
        if message["role"] == "assistant"
        for call in message.get("tool_calls") or []
    }
    found: dict[str, dict] = {}
    for message in messages:
        if message["role"] == "tool":
            found[names.get(message["tool_call_id"], "")] = json.loads(message["content"])
    return found


def _questions(reports: list[dict]) -> list[dict]:
    reported: list[dict] = [
        {
            "text": f"Candidates report this from {report['title'][:60]}: prepare it.",
            "topic": "Reported",
            "sources": [report["url"]],
        }
        for report in reports[:3]
    ]
    practice: list[dict] = [
        {"text": "Write a SQL query that ranks each city's orders by value with a window function.", "topic": "SQL"},
        {"text": "How would you handle a skewed join in Apache Spark?", "topic": "Spark"},
        {
            "text": "Design a Kafka pipeline for delivery events with exactly once writes.",
            "topic": "Kafka",
            "sources": [MADE_UP_SOURCE],
        },
        {
            "text": "Tell me about a pipeline you scheduled with Airflow and how you handled failures.",
            "topic": "Behavioural",
        },
    ]
    return reported + practice


class PrepScriptedLlm:
    def __init__(self) -> None:
        self.calls: list[list] = []

    async def chat(self, messages: list, tools: list) -> dict:
        self.calls.append(copy.deepcopy(messages))
        replies = sum(message["role"] == "assistant" for message in messages)
        results = _results(messages)
        if replies == 0:
            return _together(
                call_tool("get_job_page", {}, "I need the job description to see what the round will test."),
                call_tool("get_my_profile", {}, "I need your resume to find what to brush up on."),
            )
        if replies == 1:
            return _together(
                call_tool(
                    "match_skills",
                    {
                        "jobTitle": "Senior Data Engineer",
                        "company": "Zomato",
                        "skills": [
                            {"skill": "SQL", "evidence": "Strong SQL and Python required"},
                            {"skill": "Python", "evidence": "Strong SQL and Python required"},
                            {"skill": "Apache Spark", "evidence": "Hands on experience with Apache Spark required"},
                            {
                                "skill": "Kafka",
                                "evidence": "Experience with Kafka streaming is a plus",
                                "importance": "preferred",
                            },
                            {"skill": "Airflow", "evidence": "You will schedule jobs with Airflow on AWS"},
                        ],
                    },
                    "Your skill gaps against the job become the focus areas.",
                ),
                call_tool(
                    "search_interview_reports",
                    {"company": "Zomato", "role": "Senior Data Engineer", "round": "Round 1"},
                    "I am looking for what candidates report about this round.",
                ),
            )
        if "prep_create" not in results:
            search = results.get("search_interview_reports", {})
            reports = search.get("data", {}).get("reports", []) if search.get("ok") else []
            return call_tool(
                "prep_create",
                {
                    "company": "Zomato",
                    "role": "Senior Data Engineer",
                    "round": "Round 1",
                    "interview_date": "2027-01-08",
                    "summary": "First round leans on SQL and Spark. Kafka is a plus.",
                    "focus_areas": ["Apache Spark", "Kafka"],
                    "questions": _questions(reports),
                },
                "I am saving your prep pack so you can come back to it.",
            )
        created = results["prep_create"]
        if not created.get("ok"):
            return {
                "role": "assistant",
                "content": f"I could not save the pack: {created.get('message')} {created.get('next_step')}",
            }
        if "show_prep_dashboard" not in results:
            pack_id = created["data"]["pack"]["id"]
            return call_tool("show_prep_dashboard", {"id": pack_id}, "I am opening the pack on a dashboard for you.")
        return {"role": "assistant", "content": f"Scripted reply: {results['show_prep_dashboard']['data']['summary']}"}


def _together(*replies: dict) -> dict:
    return {"role": "assistant", "content": None, "tool_calls": [reply["tool_calls"][0] for reply in replies]}
