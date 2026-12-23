// Hard requirements are checked apart from skills so that one missing must
// have does not hide inside an average. Each requirement needs a quote from
// the job text, and the user's years come from calculate_experience.

import { samePlace } from "./places.js";
import { NO_PROFILE_ERROR, readProfile } from "./profile.js";
import { verifyEvidence } from "./text.js";

const fail = (error) => ({ ok: false, error });

const evidenceProp = {
  type: "string",
  minLength: 8,
  maxLength: 300,
  description: "A short quote copied from the job text that states this requirement.",
};

export const descriptor = {
  name: "check_dealbreakers",
  description:
    "Check hard requirements from the job (years of experience, location, work mode, notice period) against the user's profile and preferences. Pass only the requirements the job states, each with a quote from the job text. Call calculate_experience first if you pass experience.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      experience: {
        type: "object",
        required: ["minYears", "evidence"],
        additionalProperties: false,
        description: "Minimum years of experience the job asks for.",
        properties: { minYears: { type: "number", minimum: 0, maximum: 60, description: "Years, for example 5." }, evidence: evidenceProp },
      },
      location: {
        type: "object",
        required: ["places", "evidence"],
        additionalProperties: false,
        description: "Where the job is based.",
        properties: {
          places: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", maxLength: 80 }, description: "Cities or regions named in the job." },
          evidence: evidenceProp,
        },
      },
      workMode: {
        type: "object",
        required: ["mode", "evidence"],
        additionalProperties: false,
        description: "Whether the job is remote, hybrid or onsite.",
        properties: { mode: { type: "string", enum: ["remote", "hybrid", "onsite"], description: "The work mode." }, evidence: evidenceProp },
      },
      noticePeriod: {
        type: "object",
        required: ["maxDays", "evidence"],
        additionalProperties: false,
        description: "The longest notice period the job accepts.",
        properties: { maxDays: { type: "integer", minimum: 0, maximum: 365, description: "Days, for example 60." }, evidence: evidenceProp },
      },
    },
  },
};

const result = (check, status, detail) => ({ check, status, detail });

const CHECKS = {
  experience: ({ minYears }, { years }) =>
    years >= minYears
      ? result("experience", "pass", `You have ${years} years and the job asks for ${minYears}.`)
      : result("experience", "fail", `You have ${years} years but the job asks for ${minYears}.`),

  location: ({ places }, { profile }) => {
    const own = profile.preferences.locations;
    if (own.length === 0) return result("location", "unknown", "No preferred locations are saved. Add them in Parakh settings to check this.");
    const fits = places.some((place) => own.some((mine) => samePlace(place, mine)));
    return fits
      ? result("location", "pass", `The job is in ${places.join(", ")}, which is one of your preferred places.`)
      : result("location", "fail", `The job is in ${places.join(", ")}. Your preferred places are ${own.join(", ")}.`);
  },

  workMode: ({ mode }, { profile }) => {
    const own = profile.preferences.workModes;
    if (own.length === 0) return result("workMode", "unknown", "No work modes are saved. Add them in Parakh settings to check this.");
    return own.includes(mode)
      ? result("workMode", "pass", `The job is ${mode}, which you accept.`)
      : result("workMode", "fail", `The job is ${mode}. You accept ${own.join(", ")}.`);
  },

  noticePeriod: ({ maxDays }, { profile }) => {
    const own = profile.preferences.noticePeriodDays;
    if (own === null) return result("noticePeriod", "unknown", "Your notice period is not saved. Add it in Parakh settings to check this.");
    return own <= maxDays
      ? result("noticePeriod", "pass", `Your notice period is ${own} days and the job accepts up to ${maxDays}.`)
      : result("noticePeriod", "fail", `Your notice period is ${own} days but the job accepts up to ${maxDays}.`);
  },
};

export function createCheckDealbreakersTool({ storage, runState }) {
  return {
    descriptor,
    async run(args) {
      const asked = Object.keys(CHECKS).filter((name) => args[name]);
      if (asked.length === 0) {
        return fail("Pass at least one of experience, location, workMode or noticePeriod, each with a quote from the job text.");
      }
      const pageText = runState.getPageText();
      if (!pageText) return fail("No job text has been read in this run. Call get_job_page first.");
      const years = runState.getExperienceYears();
      if (args.experience && years === null) {
        return fail("Your years of experience are not known yet. Call calculate_experience first, then check experience.");
      }
      const profile = await readProfile(storage);
      if (!profile) return fail(NO_PROFILE_ERROR);

      const results = asked.map((name) => {
        const quote = verifyEvidence(pageText, args[name].evidence);
        if (!quote.ok) return result(name, "unverified", `${quote.reason} This requirement was not checked.`);
        return CHECKS[name](args[name], { profile, years });
      });
      return { ok: true, data: { allClear: results.every((item) => item.status !== "fail"), results } };
    },
  };
}
