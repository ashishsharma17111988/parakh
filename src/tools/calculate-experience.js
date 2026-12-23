// Date math the model gets wrong. Roles come from the resume text; the tool
// merges overlaps and counts months. It also remembers the total so that
// check_dealbreakers uses this number and not one the model made up.

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const FIRST_YEAR = 1970;

const fail = (error) => ({ ok: false, error });
const toIndex = (ym) => {
  const match = MONTH.exec(ym);
  return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : null;
};
const toLabel = (index) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

export function calculateExperience(roles, now) {
  const nowIndex = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const ranges = [];

  for (const [position, role] of roles.entries()) {
    const label = role.title ? `"${role.title}"` : `role ${position + 1}`;
    const start = toIndex(role.start);
    const end = role.end === "present" ? nowIndex : toIndex(role.end);
    if (start === null || start < FIRST_YEAR * 12) {
      return fail(`${label}: start must look like 2019-06 (year, dash, two digit month), from ${FIRST_YEAR} on.`);
    }
    if (end === null) {
      return fail(`${label}: end must look like 2022-03, or the word present for a current role.`);
    }
    if (start > end) return fail(`${label}: start ${role.start} is after end ${role.end}. Check the dates in the resume.`);
    if (end > nowIndex) return fail(`${label}: end ${role.end} is in the future. Use present for a current role.`);
    ranges.push([start, end]);
  }

  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [start, end] of ranges) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  const months = merged.reduce((sum, [start, end]) => sum + (end - start + 1), 0);
  return {
    ok: true,
    data: {
      years: Math.round((months / 12) * 10) / 10,
      months,
      ranges: merged.map(([start, end]) => ({ start: toLabel(start), end: toLabel(end) })),
      note: "Overlapping roles are counted once and gaps are not counted. Both end months are included.",
    },
  };
}

export const descriptor = {
  name: "calculate_experience",
  description:
    "Work out total years of professional experience from the roles in the resume. Overlapping roles count once. Read the roles and dates from get_my_profile, then pass every role here.",
  parameters: {
    type: "object",
    required: ["roles"],
    additionalProperties: false,
    properties: {
      roles: {
        type: "array",
        minItems: 1,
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
  },
};

export function createCalculateExperienceTool({ clock, runState }) {
  return {
    descriptor,
    run({ roles }) {
      const result = calculateExperience(roles, clock.now());
      if (result.ok) runState.setExperienceYears(result.data.years);
      return result;
    },
  };
}
