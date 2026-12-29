// Date math the model gets wrong: merge overlapping roles and count months.

import { fail, ok } from "../../tools/result.js";

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const FIRST_YEAR = 1970;

const PARAMETERS = {
  type: "object",
  required: ["roles"],
  additionalProperties: false,
  properties: {
    roles: {
      type: "array",
      maxItems: 30,
      description: "Every job in the resume, with start and end months.",
      items: {
        type: "object",
        required: ["start", "end"],
        additionalProperties: false,
        properties: {
          title: { type: "string", maxLength: 120, description: "Job title, used only in error messages." },
          start: { type: "string", description: "Start month as YYYY-MM, for example 2019-06." },
          end: { type: "string", description: "End month as YYYY-MM, or the word present for a current role." },
        },
      },
    },
  },
};

const monthIndex = (value) => {
  const found = MONTH.exec(value);
  return found ? Number(found[1]) * 12 + Number(found[2]) - 1 : null;
};
const monthLabel = (index) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

// One role as { start, end } month numbers, or what is wrong with it.
function range(role, position, nowIndex) {
  const label = role.title ? `"${role.title}"` : `role ${position}`;
  const start = monthIndex(role.start);
  const end = role.end === "present" ? nowIndex : monthIndex(role.end);
  if (start === null || start < FIRST_YEAR * 12) {
    return { error: `${label}: start must look like 2019-06 (year, dash, two digit month), from ${FIRST_YEAR} on.` };
  }
  if (end === null) return { error: `${label}: end must look like 2022-03, or the word present for a current role.` };
  if (start > end) {
    return { error: `${label}: start ${role.start} is after end ${role.end}. Check the dates in the resume.` };
  }
  if (end > nowIndex) return { error: `${label}: end ${role.end} is in the future. Use present for a current role.` };
  return { start, end };
}

function merge(ranges) {
  const merged = [];
  for (const { start, end } of [...ranges].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

export function calculateExperience(roles, now) {
  // Not a mistake: the resume has nothing to add up, so experience stays unknown.
  if (roles.length === 0) {
    return ok({ years: null, months: 0, ranges: [], note: "No dated jobs, so experience is unknown." });
  }
  const nowIndex = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const ranges = [];
  for (const [index, role] of roles.entries()) {
    const found = range(role, index + 1, nowIndex);
    if (found.error) return fail(found.error);
    ranges.push(found);
  }
  const merged = merge(ranges);
  const months = merged.reduce((sum, { start, end }) => sum + end - start + 1, 0);
  return ok({
    years: Math.round((months / 12) * 10) / 10,
    months,
    ranges: merged.map(({ start, end }) => ({ start: monthLabel(start), end: monthLabel(end) })),
    note: "Overlapping roles are counted once and gaps are not counted. Both end months are included.",
  });
}

export const calculateExperienceTool = (now, state) => ({
  name: "calculate_experience",
  description:
    "Work out total years of professional experience from the roles in the resume. Overlapping roles count once. " +
    "Read the roles and dates from get_my_profile, then pass every role here. " +
    "Skip this tool if the profile has no dated jobs.",
  parameters: PARAMETERS,
  run({ roles }) {
    const result = calculateExperience(roles, now());
    if (result.ok && result.data.years !== null) state.experienceYears = result.data.years;
    return result;
  },
});
