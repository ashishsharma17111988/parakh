from parakh.tools.match_skills import match_skills_tool

PAGE = "We need machine learning and Kubernetes experience."
PROFILE = {"resumeText": "Built RAG search.", "linkedinText": "", "skills": []}


class State:
    page_text = PAGE
    match = None


def run(related):
    _, _, _, call = match_skills_tool(PROFILE, State())
    item = {"skill": "machine learning", "evidence": "need machine learning", "relatedTo": related}
    return call({"skills": [item]})["data"]


def test_a_related_skill_is_a_hint_and_never_counts():
    data = run("RAG")
    assert data["missing"][0]["relatedTo"] == "RAG"
    assert data["score"] == 0


def test_a_hint_the_profile_does_not_support_is_dropped():
    assert "relatedTo" not in run("Terraform")["missing"][0]
