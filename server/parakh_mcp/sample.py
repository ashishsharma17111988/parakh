"""A search that answers from fixed sample reports, for trying the server
without a Tavily key: python -m parakh_mcp --offline-search. The addresses are
made up, so the packs it makes are for trying things out only."""

from .search import Report

SAMPLE_REPORTS = [
    Report(
        title="Sample: data engineer round 1, SQL and Spark",
        url="https://sample.parakh.invalid/reports/data-engineer-round-1",
        snippet="Sample text. Window functions in SQL, then a Spark question on skewed joins and partitioning.",
        published=None,
    ),
    Report(
        title="Sample: streaming design question",
        url="https://sample.parakh.invalid/reports/streaming-design",
        snippet="Sample text. Design an events pipeline with Kafka, and explain how you avoid duplicates.",
        published=None,
    ),
    Report(
        title="Sample: past project deep dive",
        url="https://sample.parakh.invalid/reports/project-deep-dive",
        snippet="Sample text. Walk through a pipeline you built, how it failed once and what you changed.",
        published=None,
    ),
]


class OfflineSearch:
    async def search(self, query: str, max_results: int) -> list[Report]:
        return SAMPLE_REPORTS[:max_results]
