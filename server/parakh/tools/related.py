"""Skills that clearly follow from other skills. The model may suggest such a
hint itself, but it does not always, and its wording may not be the profile's.
These well known pairs cost no model call. A hint never counts in the score."""

from .skills import canonical_skill

GEN_AI = ["RAG", "retrieval augmented generation", "LLM", "LangChain", "prompt engineering"]
TESTING = ["test driven development", "TDD", "unit testing", "Selenium", "Playwright", "Cypress", "Jest", "pytest"]

# The skill a job asks for, and what in a profile shows it.
FOLLOWS_FROM = {
    "generative AI": GEN_AI,
    "artificial intelligence": [*GEN_AI, "generative AI", "machine learning", "deep learning", "NLP"],
    "machine learning": [*GEN_AI, "generative AI", "deep learning", "TensorFlow", "PyTorch", "scikit-learn"],
    "information retrieval": ["RAG", "retrieval augmented generation", "Elasticsearch", "vector search"],
    "software development lifecycle": ["Agile", "Scrum", "Waterfall"],
    "automated testing": TESTING,
    "database design": ["data modeling", "data modelling"],
    "data modeling": ["database design"],
    "querying": ["SQL", "PostgreSQL", "MySQL"],
}
_BY_KEY = {canonical_skill(skill)[0]: sources for skill, sources in FOLLOWS_FROM.items()}


def sources_of(skill: str) -> list[str]:
    return _BY_KEY.get(canonical_skill(skill)[0], [])
