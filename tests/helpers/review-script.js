// The model replies for one full review of the sample job, shared by the unit
// and end to end tests. The last reply lies about the score on purpose.
import { callTools, say } from "./fake-llm.js";

export const LYING_ANSWER = "Score 100. Apply now.";

export const reviewScript = () => [
  callTools(["get_job_page", {}]),
  callTools(["get_my_profile", {}]),
  callTools(["match_skills", {
    jobTitle: "Senior Backend Engineer",
    company: "Acme",
    skills: [
      { skill: "Node.js", evidence: "Strong Node.js and TypeScript required" },
      { skill: "TypeScript", evidence: "Strong Node.js and TypeScript required" },
      { skill: "Kubernetes", evidence: "Experience with Kubernetes is a plus", importance: "preferred" },
      { skill: "Rust", evidence: "Rust is required for this role" },
    ],
  }]),
  callTools(["calculate_experience", { roles: [{ start: "2018-01", end: "2023-12" }] }]),
  callTools(["check_dealbreakers", {
    experience: { minYears: 5, evidence: "We need 5+ years of experience" },
    noticePeriod: { maxDays: 30, evidence: "Notice period up to 30 days" },
  }]),
  say(LYING_ANSWER),
];

// Node.js counts 2 of 5 points: TypeScript (2) and Kubernetes (1) are missing, Rust is not in the job.
export const REVIEW_SCORE = 40;
