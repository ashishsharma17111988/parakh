import pytest

from parakh.tools.match_skills import match_skills_tool

PAGE = "We need machine learning and Kubernetes experience."
PROFILE = {"resumeText": "Built RAG search.", "linkedinText": "", "skills": []}


class State:
    page_text = PAGE
    match = None


def run(related=None, skill="machine learning", resume="Built RAG search."):
    _, _, _, call = match_skills_tool({**PROFILE, "resumeText": resume}, State())
    item = {"skill": skill, "evidence": PAGE}
    if related is not None:
        item["relatedTo"] = related
    return call({"skills": [item]})["data"]


def test_a_related_skill_is_a_hint_and_never_counts():
    data = run("RAG")
    assert data["missing"][0]["relatedTo"] == "RAG"
    assert data["score"] == 0


def test_a_hint_the_profile_does_not_support_is_dropped():
    assert "relatedTo" not in run("Terraform", resume="Built search pages.")["missing"][0]


@pytest.mark.parametrize("related", [None, "", "RAG pipelines at scale"])
def test_a_well_known_hint_shows_when_the_model_gives_none_or_words_it_differently(related):
    data = run(related)
    assert data["missing"][0]["relatedTo"] == "RAG" and data["score"] == 0


def test_no_hint_for_a_skill_that_does_not_follow():
    assert "relatedTo" not in run(skill="Kubernetes")["missing"][0]
