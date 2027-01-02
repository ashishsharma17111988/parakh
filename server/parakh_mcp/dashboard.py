"""The prep dashboard, drawn with Prefab. Every word that came from the model
or the web goes into the page's state and is shown through fixed templates,
so none of it can become part of the page's structure."""

from datetime import date

from prefab_ui.app import PrefabApp
from prefab_ui.components import (
    Column,
    DataTable,
    DataTableColumn,
    Heading,
    Metric,
    Muted,
    Row,
    Tab,
    Tabs,
    Text,
)

from .packs import PrepPack

BRAND = "Parakh Prep by UVAS Solutions"
# The bundled renderer loads nothing from the internet, so the page can forbid
# every outside connection.
PAGE_POLICY = "; ".join(
    [
        "default-src 'none'",
        "script-src 'unsafe-inline'",
        "style-src 'unsafe-inline'",
        "img-src data:",
        "font-src data:",
        "connect-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'none'",
    ]
)


def days_left(interview_date: str | None, today: date) -> int | None:
    if not interview_date:
        return None
    return (date.fromisoformat(interview_date) - today).days


def _state(pack: PrepPack, today: date) -> dict:
    left = days_left(pack.interview_date, today)
    sources = {url for question in pack.questions for url in question.sources}
    return {
        "company": pack.company,
        "role": pack.role,
        "when": " · ".join(part for part in [pack.round, pack.interview_date or "date not set"] if part),
        "summary": pack.summary or "No summary yet.",
        "daysLeft": "not set" if left is None else ("passed" if left < 0 else str(left)),
        "questions": [
            {
                "question": question.text,
                "topic": question.topic or "general",
                "kind": "Reported by candidates" if question.kind == "reported" else "Practice",
                "reports": question.report_count,
            }
            for question in pack.questions
        ],
        "focus": [{"area": area} for area in pack.focus_areas],
        "sources": [{"url": url} for url in sorted(sources)],
    }


def build_dashboard(pack: PrepPack, today: date) -> PrefabApp:
    reported = sum(question.kind == "reported" for question in pack.questions)
    with Column(gap=4) as view:
        Heading(BRAND)
        Text("{{ role }} at {{ company }}")
        Muted("{{ when }}")
        with Row(gap=4):
            Metric(label="Questions", value=len(pack.questions))
            Metric(label="Reported by candidates", value=reported)
            Metric(label="Practice", value=len(pack.questions) - reported)
            Metric(label="Days to interview", value="{{ daysLeft }}")
        with Tabs():
            with Tab(title="Questions"):
                DataTable(
                    columns=[
                        DataTableColumn(key="question", header="Question"),
                        DataTableColumn(key="topic", header="Topic", sortable=True),
                        DataTableColumn(key="kind", header="Kind", sortable=True),
                        DataTableColumn(key="reports", header="Reports", sortable=True, align="right"),
                    ],
                    rows="{{ questions }}",
                    search=True,
                )
            with Tab(title="Focus areas"):
                DataTable(columns=[DataTableColumn(key="area", header="Brush up on")], rows="{{ focus }}")
            with Tab(title="Summary"):
                Text("{{ summary }}")
            with Tab(title="Sources"):
                DataTable(columns=[DataTableColumn(key="url", header="Candidate report")], rows="{{ sources }}")
        Muted("Reported questions come from candidate reports found by search. Practice questions are suggestions.")
    return PrefabApp(title=BRAND, view=view, state=_state(pack, today))


def dashboard_page(pack: PrepPack, today: date) -> str:
    return build_dashboard(pack, today).html(renderer_mode="bundled")


def summary_text(pack: PrepPack, link: str) -> str:
    """What the model reads back. It gets counts and the link, not the page."""
    reported = sum(question.kind == "reported" for question in pack.questions)
    return (
        f"Dashboard ready for {pack.role} at {pack.company}: {len(pack.questions)} questions, "
        f"{reported} reported by candidates, {len(pack.focus_areas)} focus areas. Open it at {link}"
    )
