// Saves a reviewed job to the local tracker. The score is read from the run
// state that match_skills filled in, so the model cannot save a different one.

export const APPLICATIONS_KEY = "applications";
export const MAX_APPLICATIONS = 500;
export const STATUSES = ["saved", "applied", "interviewing", "rejected", "skipped"];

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

function cleanUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function createSaveApplicationTool({ storage, clock, runState, newId }) {
  return {
    descriptor,
    async run({ title, company, url, notes }) {
      const match = runState.getMatch();
      if (!match) return fail("There is no match score yet. Call match_skills first, because the saved score comes from its result.");

      const link = url === undefined || url === "" ? null : cleanUrl(url);
      if (url && link === null) return fail("url must start with http:// or https://. Leave it out if you do not have one.");

      let replaced = false;
      let saved = null;
      await storage.update(APPLICATIONS_KEY, (current) => {
        const list = Array.isArray(current) ? current : [];
        const existing = link ? list.find((entry) => entry.url === link) : undefined;
        replaced = existing !== undefined;
        saved = {
          id: existing ? existing.id : newId(),
          savedAt: clock.now().toISOString(),
          title,
          company,
          url: link,
          score: match.score,
          matched: match.matched,
          missing: match.missing,
          status: existing ? existing.status : "saved",
          notes: notes ?? "",
        };
        const others = list.filter((entry) => entry.id !== saved.id);
        return [saved, ...others].slice(0, MAX_APPLICATIONS);
      });
      return { ok: true, data: { saved, replaced } };
    },
  };
}
