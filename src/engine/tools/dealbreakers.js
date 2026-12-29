// Hard requirements are checked apart from skills, so that one missing must
// have does not hide inside an average. Each needs a quote from the job text.

import { fail, ok } from "../../tools/result.js";
import { samePlace } from "./places.js";
import { NO_PROFILE_ERROR } from "./profile.js";
import { verifyEvidence } from "./text.js";

const EVIDENCE = {
  type: "string",
  minLength: 8,
  maxLength: 300,
  description: "A short quote copied from the job text that states this requirement.",
};

const requirement = (description, field, schema) => ({
  type: "object",
  required: [field, "evidence"],
  additionalProperties: false,
  description,
  properties: { [field]: schema, evidence: EVIDENCE },
});

const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  properties: {
    experience: requirement("Minimum years of experience the job asks for.", "minYears", {
      type: "number",
      minimum: 0,
      maximum: 60,
      description: "Years, for example 5.",
    }),
    location: requirement("Where the job is based.", "places", {
      type: "array",
      minItems: 1,
      maxItems: 10,
      items: { type: "string", maxLength: 80 },
      description: "Cities or regions named in the job.",
    }),
    workMode: requirement("Whether the job is remote, hybrid or onsite.", "mode", {
      type: "string",
      enum: ["remote", "hybrid", "onsite"],
      description: "The work mode.",
    }),
    noticePeriod: requirement("The longest notice period the job accepts.", "maxDays", {
      type: "integer",
      minimum: 0,
      maximum: 365,
      description: "Days, for example 60.",
    }),
  },
};

const unknown = (detail) => ["unknown", detail];

const CHECKS = {
  experience({ minYears }, _profile, years) {
    if (years >= minYears) return ["pass", `You have ${years} years and the job asks for ${minYears}.`];
    return ["fail", `You have ${years} years but the job asks for ${minYears}.`];
  },
  location({ places }, profile) {
    const asked = places.join(", ");
    const own = profile.preferences.locations;
    if (own.length === 0)
      return unknown("No preferred locations are saved. Add them in Parakh settings to check this.");
    if (places.some((place) => own.some((mine) => samePlace(place, mine)))) {
      return ["pass", `The job is in ${asked}, which is one of your preferred places.`];
    }
    return ["fail", `The job is in ${asked}. Your preferred places are ${own.join(", ")}.`];
  },
  workMode({ mode }, profile) {
    const own = profile.preferences.workModes;
    if (own.length === 0) return unknown("No work modes are saved. Add them in Parakh settings to check this.");
    if (own.includes(mode)) return ["pass", `The job is ${mode}, which you accept.`];
    return ["fail", `The job is ${mode}. You accept ${own.join(", ")}.`];
  },
  noticePeriod({ maxDays }, profile) {
    const own = profile.preferences.noticePeriodDays;
    if (own === null) return unknown("Your notice period is not saved. Add it in Parakh settings to check this.");
    if (own <= maxDays) return ["pass", `Your notice period is ${own} days and the job accepts up to ${maxDays}.`];
    return ["fail", `Your notice period is ${own} days but the job accepts up to ${maxDays}.`];
  },
};

export const checkDealbreakersTool = (profile, state) => ({
  name: "check_dealbreakers",
  description:
    "Check hard requirements from the job (years of experience, location, work mode, notice period) against the user's profile and " +
    "preferences. Pass only the requirements the job states, each with a quote from the job text. Call calculate_experience first if you pass experience.",
  parameters: PARAMETERS,
  run(args) {
    const asked = Object.keys(CHECKS).filter((name) => Object.hasOwn(args, name));
    if (asked.length === 0) {
      return fail(
        "Pass at least one of experience, location, workMode or noticePeriod, each with a quote from the job text.",
      );
    }
    if (!state.pageText) return fail("No job text has been read in this run. Call get_job_page first.");
    if (Object.hasOwn(args, "experience") && state.experienceYears === null) {
      return fail(
        "Your years of experience are not known yet. Call calculate_experience first, then check experience.",
      );
    }
    if (profile === null) return fail(NO_PROFILE_ERROR);

    const results = asked.map((name) => {
      const problem = verifyEvidence(state.pageText, args[name].evidence);
      const [status, detail] = problem
        ? ["unverified", `${problem} This requirement was not checked.`]
        : CHECKS[name](args[name], profile, state.experienceYears);
      return { check: name, status, detail };
    });
    return ok({ allClear: results.every((item) => item.status !== "fail"), results });
  },
});
