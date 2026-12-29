from datetime import UTC, datetime

import pytest

from parakh.tools import RunState, create_tools, match_skills
from parakh.tools.places import same_place
from parakh.tools.profile import normalize_profile, profile_text
from parakh.tools.skills import canonical_skill, names_used, searchable_forms
from parakh.tools.text import contains_term, text_norm, verify_evidence

PAGE = "Senior Backend Engineer at Acme, Bengaluru. We need 5+ years of experience. Strong Node.js and TypeScript required. Hybrid role."
PROFILE = {
    "resumeText": "Backend engineer. PostgreSQL.",
    "linkedinText": "Skills: Kubernetes",
    "skills": ["Node"],
    "preferences": {},
}


def tools(profile=PROFILE, page=PAGE, years=None):
    state = RunState(page_text=page, experience_years=years)
    built = create_tools(
        page={"title": "", "url": "", "text": page or ""},
        profile=normalize_profile(profile),
        now=lambda: datetime(2026, 6, 15, tzinfo=UTC),
        state=state,
    )
    return {tool.name: tool.run for tool in built}


def test_text_matching_keeps_c_plus_plus_and_matches_whole_words():
    assert text_norm("C++, C# and Node.js!") == "c++ c# and node js"
    assert not contains_term(text_norm("we use javascript"), "java")
    assert verify_evidence(PAGE, "Strong Node.js and TypeScript") is None
    assert "not found" in verify_evidence(PAGE, "five years of Rust")
    assert "too short" in verify_evidence(PAGE, "Node")


def test_skill_aliases_and_city_aliases():
    assert canonical_skill("JS")[0] == canonical_skill("JavaScript")[0]
    assert canonical_skill("Java")[0] != canonical_skill("JavaScript")[0]
    assert "js" not in searchable_forms("JavaScript")
    assert "c++" in searchable_forms("C++")
    assert same_place("Bengaluru", "Bangalore") and same_place("Pune, India", "Pune")
    assert not same_place("Mumbai", "Pune") and not same_place("", "Pune")


def test_profiles_are_tidied_and_empty_ones_rejected():
    assert normalize_profile({"resumeText": "  ", "skills": []}) is None
    tidy = normalize_profile(
        {"skills": [" a ", "a", 3, ""], "preferences": {"workModes": ["Remote"], "noticePeriodDays": -1}}
    )
    assert tidy["skills"] == ["a"]
    assert tidy["preferences"] == {"locations": [], "workModes": ["remote"], "noticePeriodDays": None}


def test_duplicate_skills_collapse_and_required_wins():
    quote = "Strong Node.js and TypeScript required"
    data = tools()["match_skills"](
        {
            "skills": [
                {"skill": "Node", "evidence": quote, "importance": "preferred"},
                {"skill": "node.js", "evidence": quote},
            ]
        }
    )["data"]
    assert [item["importance"] for item in data["matched"]] == ["required"]


def test_a_quote_must_mention_the_skill_and_linkedin_text_counts():
    run = tools(page="Experience with Kubernetes is needed. Hybrid role.")["match_skills"]
    data = run(
        {
            "skills": [
                {"skill": "Kubernetes", "evidence": "Experience with Kubernetes is needed"},
                {"skill": "Python", "evidence": "Kubernetes is needed"},
            ]
        }
    )["data"]
    assert data["matched"][0]["via"] == "resume or profile text"
    assert "does not mention" in data["unverified"][0]["reason"]


def test_job_title_and_company_are_kept_only_when_the_job_text_has_them():
    skills = [{"skill": "Node.js", "evidence": "Strong Node.js and TypeScript required"}]
    data = tools()["match_skills"]({"skills": skills, "jobTitle": "Senior Backend Engineer", "company": "Initech"})[
        "data"
    ]
    assert data["posting"] == {"title": "Senior Backend Engineer", "company": ""}


def test_requirements_without_a_saved_preference_or_a_real_quote():
    check = tools()["check_dealbreakers"]
    assert (
        check({"workMode": {"mode": "hybrid", "evidence": "Hybrid role"}})["data"]["results"][0]["status"] == "unknown"
    )
    unverified = check({"workMode": {"mode": "onsite", "evidence": "Fully onsite in the office"}})["data"]
    assert unverified["results"][0]["status"] == "unverified" and unverified["allClear"]
    assert "calculate_experience" in check({"experience": {"minYears": 5, "evidence": "We need 5+ years"}})["error"]


def test_experience_uses_today_and_explains_bad_dates():
    run = tools()["calculate_experience"]
    assert run({"roles": [{"start": "2026-01", "end": "present"}]})["data"]["months"] == 6
    for start, end, words in [
        ("2020-5", "2021-01", "2019-06"),
        ("2021-01", "2020-01", "after end"),
        ("2020-01", "2027-01", "future"),
        ("2020-01", "soon", "present"),
    ]:
        assert words in run({"roles": [{"start": start, "end": end}]})["error"]


def test_a_page_without_text_says_to_paste_the_job():
    assert "paste the job text" in tools(page="Loading")["get_job_page"]({})["error"]


def test_matching_needs_the_job_text_and_at_least_one_real_quote():
    skills = {"skills": [{"skill": "Rust", "evidence": "Five years of Rust", "importance": "required"}]}
    assert "get_job_page" in tools(page=None)["match_skills"](skills)["error"]
    assert "None of the skills could be verified" in tools()["match_skills"](skills)["error"]


def test_skills_the_model_left_out_are_added_back():
    state = RunState(page_text=PAGE + "\nWe use Kubernetes and Terraform.")
    built = create_tools(
        page={"title": "", "url": "", "text": "", "spotted": ["node.js", "kubernetes", "terraform", "golang"]},
        profile=normalize_profile(PROFILE),
        now=lambda: datetime(2026, 6, 15, tzinfo=UTC),
        state=state,
    )
    match = next(tool for tool in built if tool.name == "match_skills")
    data = match.run(
        {
            "skills": [
                {"skill": "Node", "evidence": "Strong Node.js and TypeScript required"},
                {"skill": "Terraform", "evidence": "Deep Terraform knowledge"},
            ]
        }
    )["data"]
    # Listed once, not on the page, or added from the page line that names it.
    assert [item["skill"] for item in data["matched"]] == ["node.js", "kubernetes"]
    assert [(item["skill"], item["importance"]) for item in data["missing"]] == [("terraform", "unstated")]
    assert data["missing"][0]["evidence"] == "We use Kubernetes and Terraform."
    assert data["unverified"] == []
    assert data["score"] == 75


def test_a_longer_name_for_a_listed_skill_is_not_added_twice():
    page = "We need the Spring Boot framework, Java 17 and AWS Lambda on AWS."
    state = RunState(page_text=page)
    built = create_tools(
        page={"title": "", "url": "", "text": "", "spotted": ["spring boot", "java", "amazon web services"]},
        profile=normalize_profile(PROFILE),
        now=lambda: datetime(2026, 6, 15, tzinfo=UTC),
        state=state,
    )
    match = next(tool for tool in built if tool.name == "match_skills")
    listed = ["Spring Boot framework", "Java 17", "AWS Lambda"]
    data = match.run({"skills": [{"skill": name, "evidence": page} for name in listed]})["data"]
    names = [item["skill"] for item in data["matched"] + data["missing"]]
    # AWS Lambda is a thing of its own, so AWS is still added.
    assert names == [*listed, "amazon web services"]


@pytest.mark.parametrize(
    ("resume", "via"), [("Ran Kubernetes clusters", "resume or profile text"), ("Wrote Java", "profile skills")]
)
def test_profile_skills_means_the_resume_does_not_show_it(resume, via):
    profile = {"resumeText": resume, "linkedinText": "", "skills": ["Kubernetes"], "preferences": {}}
    assert match_skills._found_in_profile("Kubernetes", profile, text_norm(profile_text(profile))) == via


def test_a_posting_naming_a_skill_another_way_is_said_as_it_writes_it():
    forms = canonical_skill("K8s")[2]
    assert names_used("Run Kubernetes. K8s daily.", forms, "kubernetes") == ["Kubernetes", "K8s"]
    assert names_used("Run Kubernetes.", forms, "kubernetes") == []
    assert names_used("We use C Sharp", canonical_skill("C#")[2], "c#") == ["C Sharp"]
    assert canonical_skill("Software Development Lifecycle")[0] == canonical_skill("SDLC")[0]
    assert canonical_skill("ASP.NET")[0] != canonical_skill(".NET")[0]
