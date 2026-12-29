// The match score lives here, not in the model (ADR 0004). The model lists the
// skills with a quote for each. Every quote is checked against the page text,
// then the verified skills are compared with the profile.

import { fail, ok } from "../../tools/result.js";
import { NO_PROFILE_ERROR, profileText } from "./profile.js";
import { sourcesOf } from "./related.js";
import { namesUsed } from "../../tools/quick-check.js";
import { canonicalSkill, isKnownSkill, searchableForms, skillForms } from "./skills.js";
import { clip, containsTerm, textNorm, verifyEvidence } from "./text.js";

// "unstated" is a skill the model left out, so nothing says how much the job wants it.
export const WEIGHTS = { required: 2, preferred: 1, unstated: 1 };
const MAX_QUOTE_CHARS = 120;

// Words that lengthen a skill's name without making it another skill.
export const FILLER = [
  "framework",
  "programming",
  "language",
  "development",
  "experience",
  "skill",
  "skills",
  "tool",
  "tools",
];

const STRING = { type: "string", maxLength: 200 };
const PARAMETERS = {
  type: "object",
  required: ["skills"],
  additionalProperties: false,
  properties: {
    jobTitle: { ...STRING, description: "The job title, copied exactly from the job text." },
    company: { ...STRING, description: "The hiring company, copied exactly from the job text." },
    skills: {
      type: "array",
      minItems: 1,
      maxItems: 40,
      description: "The skills and tools the job asks for.",
      items: {
        type: "object",
        required: ["skill", "evidence"],
        additionalProperties: false,
        properties: {
          skill: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "One skill or tool, for example Node.js.",
          },
          evidence: {
            type: "string",
            minLength: 8,
            maxLength: 300,
            description: "A short quote copied word for word from the job text. It must contain the skill's name.",
          },
          relatedTo: {
            type: "string",
            maxLength: 60,
            description:
              "Only for a skill the profile does not name but clearly shows, for example RAG for machine learning. Give that skill or experience exactly as the profile writes it.",
          },
          importance: {
            type: "string",
            enum: ["required", "preferred"],
            description: "required for must haves (the default), preferred for nice to haves.",
          },
        },
      },
    },
  },
};

const importanceOf = (item) => item.importance ?? "required";

// If the model lists a skill twice, one entry is kept and "required" wins.
function dedupe(items) {
  const byKey = new Map();
  for (const item of items) {
    const { key } = canonicalSkill(item.skill);
    if (!byKey.has(key) || importanceOf(item) === "required") byKey.set(key, item);
  }
  return [...byKey.values()];
}

// "profile skills" means only the skills list names it, so the resume does not show it.
function foundInProfile(skill, { profile, resumeNorm }) {
  if (searchableForms(skill).some((form) => containsTerm(resumeNorm, form))) return "resume or profile text";
  const { key } = canonicalSkill(skill);
  return profile.skills.some((own) => canonicalSkill(own).key === key) ? "profile skills" : null;
}

// What in the profile suggests the person has a skill they did not name.
const hint = (item, person) =>
  [(item.relatedTo ?? "").trim(), ...sourcesOf(item.skill)].find((source) => source && foundInProfile(source, person));

function badQuote(pageText, item) {
  const problem = verifyEvidence(pageText, item.evidence);
  if (problem) return problem;
  const evidence = textNorm(item.evidence);
  if (skillForms(item.skill).some((form) => containsTerm(evidence, form))) return null;
  return "The quote does not mention this skill.";
}

// quoted: code cut the evidence from the page itself, so it needs no check.
function classify(item, person, { quoted = false } = {}) {
  const { label, forms } = canonicalSkill(item.skill);
  const askedAs = namesUsed(person.pageText, forms, label);
  const base = {
    skill: label,
    ...(askedAs.length && { askedAs }),
    importance: importanceOf(item),
    evidence: item.evidence.trim(),
  };
  const problem = quoted ? null : badQuote(person.pageText, item);
  if (problem) return { ...base, status: "unverified", reason: problem };

  const via = foundInProfile(item.skill, person);
  if (via) return { ...base, status: "matched", via };
  // A hint for the person to confirm. It never counts towards the score.
  const related = hint(item, person);
  return related ? { ...base, status: "missing", relatedTo: related } : { ...base, status: "missing" };
}

// "Spring Boot framework" and "Java 17" are Spring Boot and Java.
function sameSkillKey(name) {
  // A known name is not cut down: "software development life cycle" is one.
  if (isKnownSkill(name)) return canonicalSkill(name).key;
  const words = textNorm(name)
    .split(" ")
    .filter((word) => word && !FILLER.includes(word) && !/^\d+$/.test(word));
  return canonicalSkill(words.join(" ") || name).key;
}

function lineNaming(pageText, skill) {
  const forms = searchableForms(skill);
  const line = pageText.split(/\r\n|[\n\r\v\f\u2028\u2029]/).find((one) => {
    const norm = textNorm(one);
    return forms.some((form) => containsTerm(norm, form));
  });
  return line === undefined ? null : clip(line.trim(), MAX_QUOTE_CHARS);
}

// Skills the extension saw in the posting that the model did not list with a
// good quote. Without them a review shows less than the free quick check did.
function leftOut(spotted, listed, person) {
  const seen = new Set(listed.map((item) => sameSkillKey(item.skill)));
  const added = [];
  for (const skill of spotted) {
    const key = sameSkillKey(skill);
    const quote = seen.has(key) ? null : lineNaming(person.pageText, skill);
    if (!quote) continue;
    seen.add(key);
    added.push(classify({ skill, evidence: quote, importance: "unstated" }, person, { quoted: true }));
  }
  return added;
}

// Kept only when the words really are in the job text, like any other quote.
function fromPage(pageText, value = "") {
  const wanted = textNorm(value);
  return wanted && containsTerm(textNorm(pageText), wanted) ? value.trim() : "";
}

function score(counted) {
  const points = (items) => items.reduce((sum, item) => sum + WEIGHTS[item.importance], 0);
  const total = points(counted);
  const earned = points(counted.filter((item) => item.status === "matched"));
  return { score: Math.floor((100 * earned) / total + 0.5), earned, total };
}

export const matchSkillsTool = (profile, state, spotted = []) => ({
  name: "match_skills",
  description:
    "Compare the skills a job asks for with the skills in the user's saved resume. Every skill needs a short quote from the job text " +
    "as evidence, and the tool checks the quote is really in the job text. Returns the match score, matched skills, missing skills, " +
    "and any skills it could not verify. The score comes from this tool only.",
  parameters: PARAMETERS,
  run({ skills, jobTitle, company }) {
    if (!state.pageText) {
      return fail(
        "No job text has been read in this run. Call get_job_page first, then pass skills with quotes from it.",
      );
    }
    if (profile === null) return fail(NO_PROFILE_ERROR);

    const person = { pageText: state.pageText, profile, resumeNorm: textNorm(profileText(profile)) };
    const checked = dedupe(skills).map((item) => classify(item, person));
    const listed = checked.filter((item) => item.status !== "unverified");
    const counted = [...listed, ...leftOut(spotted, listed, person)];
    const kept = new Set(counted.map((item) => sameSkillKey(item.skill)));
    const unverified = checked.filter((item) => item.status === "unverified" && !kept.has(sameSkillKey(item.skill)));

    if (counted.length === 0) {
      const reasons = unverified.map((item) => `${item.skill}: ${item.reason}`).join("; ");
      return fail(
        `None of the skills could be verified against the job text (${reasons}). Copy the exact words from the job text as the quote for each skill.`,
      );
    }

    const matched = counted.filter((item) => item.status === "matched");
    const missing = counted.filter((item) => item.status === "missing");
    const points = score(counted);
    state.match = { score: points.score, matched: matched.length, missing: missing.length };
    return ok({
      score: points.score,
      posting: { title: fromPage(state.pageText, jobTitle), company: fromPage(state.pageText, company) },
      basis: `${points.earned} of ${points.total} weighted points. Required skills count 2, preferred skills count 1. Skills Parakh found in the job text that were not listed count 1. Unverified skills are not counted.`,
      matched,
      missing,
      unverified,
      note: "The score is a signal, not a verdict.",
    });
  },
});
