// Saves a reviewed job to the local tracker. The score is read from the run
// state that match_skills filled in, so the model cannot save a different one.

import { cleanUrl, saveApplication } from "./applications.js";

const fail = (error) => ({ ok: false, error });

export const descriptor = {
  name: "save_application",
  description:
    "Save the reviewed job to the user's tracker with the match score from match_skills. Only call this when the user asked to save the job, after match_skills has run.",
  parameters: {
    type: "object",
    required: ["title", "company"],
    additionalProperties: false,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200, description: "The job title." },
      company: { type: "string", minLength: 1, maxLength: 200, description: "The company name." },
      url: { type: "string", maxLength: 2000, description: "The address of the job page, if known. Must start with http:// or https://." },
      notes: { type: "string", maxLength: 500, description: "One short line the user may want to remember." },
    },
  },
};

export function createSaveApplicationTool({ storage, clock, runState, newId }) {
  return {
    descriptor,
    async run({ title, company, url, notes }) {
      const match = runState.getMatch();
      if (!match) return fail("There is no match score yet. Call match_skills first, because the saved score comes from its result.");

      const link = url === undefined || url === "" ? null : cleanUrl(url);
      if (url && link === null) return fail("url must start with http:// or https://. Leave it out if you do not have one.");

      const result = await saveApplication(storage, {
        id: newId(),
        savedAt: clock.now().toISOString(),
        title,
        company,
        url: link,
        score: match.score,
        matched: match.matched,
        missing: match.missing,
        notes,
      });
      return { ok: true, data: result };
    },
  };
}
