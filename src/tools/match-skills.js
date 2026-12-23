// The match score lives here, not in the model (ADR 0004). The model reads the
// job and lists the skills with a quote for each. We check every quote against
// the page text, then compare the verified skills with the saved profile.

import { NO_PROFILE_ERROR, readProfile } from "./profile.js";
import { canonicalSkill, searchableForms, skillForms } from "./skills.js";
import { containsTerm, textNorm, verifyEvidence } from "./text.js";

const WEIGHTS = { required: 2, preferred: 1 };
const fail = (error) => ({ ok: false, error });

export const descriptor = {
  name: "match_skills",
  description:
    "Compare the skills a job asks for with the skills in the user's saved resume. Every skill needs a short quote from the job text as evidence, and the tool checks the quote is really in the job text. Returns the match score, matched skills, missing skills, and any skills it could not verify. The score comes from this tool only.",
  parameters: {
    type: "object",
    required: ["skills"],
    additionalProperties: false,
    properties: {
      jobTitle: { type: "string", maxLength: 200, description: "The job title, copied exactly from the job text." },
      company: { type: "string", maxLength: 200, description: "The hiring company, copied exactly from the job text." },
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
            skill: { type: "string", minLength: 1, maxLength: 60, description: "One skill or tool, for example Node.js." },
            evidence: {
              type: "string",
              minLength: 8,
              maxLength: 300,
              description: "A short quote copied from the job text that asks for this skill.",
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
  },
};

function profileMatch(skill, profile, resumeNorm) {
  const { key } = canonicalSkill(skill);
  if (profile.skills.some((own) => canonicalSkill(own).key === key)) return "profile skills";
  if (searchableForms(skill).some((form) => containsTerm(resumeNorm, form))) return "resume or profile text";
  return null;
}

// If the model lists a skill twice, keep one entry and let "required" win.
function dedupe(items) {
  const byKey = new Map();
  for (const item of items) {
    const key = canonicalSkill(item.skill).key;
    const seen = byKey.get(key);
    if (!seen || (item.importance === "required" && seen.importance !== "required")) byKey.set(key, item);
  }
  return [...byKey.values()];
}

function classify(item, pageText, profile, resumeNorm) {
  const importance = item.importance ?? "required";
  const label = canonicalSkill(item.skill).label;
  const base = { skill: label, importance, evidence: item.evidence.trim() };

  const quote = verifyEvidence(pageText, item.evidence);
  if (!quote.ok) return { ...base, status: "unverified", reason: quote.reason };

  const evidenceNorm = textNorm(item.evidence);
  if (!skillForms(item.skill).some((form) => containsTerm(evidenceNorm, form))) {
    return { ...base, status: "unverified", reason: "The quote does not mention this skill." };
  }

  const via = profileMatch(item.skill, profile, resumeNorm);
  return via ? { ...base, status: "matched", via } : { ...base, status: "missing" };
}

// Kept only when the words really are in the job text, like any other quote.
const fromPage = (pageText, value = "") => {
  const wanted = textNorm(value);
  return wanted && containsTerm(textNorm(pageText), wanted) ? value.trim() : "";
};

export function createMatchSkillsTool({ storage, runState }) {
  return {
    descriptor,
    async run({ skills, jobTitle, company }) {
      const pageText = runState.getPageText();
      if (!pageText) {
        return fail("No job text has been read in this run. Call get_job_page first, then pass skills with quotes from it.");
      }
      const profile = await readProfile(storage);
      if (!profile) return fail(NO_PROFILE_ERROR);

      const resumeNorm = textNorm(`${profile.resumeText}\n${profile.linkedinText}`);
      const checked = dedupe(skills).map((item) => classify(item, pageText, profile, resumeNorm));
      const counted = checked.filter((item) => item.status !== "unverified");
      const unverified = checked.filter((item) => item.status === "unverified");

      if (counted.length === 0) {
        const reasons = unverified.map((item) => `${item.skill}: ${item.reason}`).join("; ");
        return fail(`None of the skills could be verified against the job text (${reasons}). Copy the exact words from the job text as the quote for each skill.`);
      }

      const weight = (item) => WEIGHTS[item.importance];
      const total = counted.reduce((sum, item) => sum + weight(item), 0);
      const matchedItems = counted.filter((item) => item.status === "matched");
      const earned = matchedItems.reduce((sum, item) => sum + weight(item), 0);
      const score = Math.round((100 * earned) / total);
      const missing = counted.filter((item) => item.status === "missing");

      runState.setMatch({ score, matched: matchedItems.length, missing: missing.length });
      return {
        ok: true,
        data: {
          score,
          posting: { title: fromPage(pageText, jobTitle), company: fromPage(pageText, company) },
          basis: `${earned} of ${total} weighted points. Required skills count 2, preferred skills count 1. Unverified skills are not counted.`,
          matched: matchedItems,
          missing,
          unverified,
          note: "The score is a signal, not a verdict.",
        },
      };
    },
  };
}
