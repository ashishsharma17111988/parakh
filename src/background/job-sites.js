// The addresses that are job postings. Chrome itself matches them, so Parakh
// learns nothing about the pages you visit (ADR 0011).

const on = (hostSuffix, rest = {}) => ({ hostSuffix, schemes: ["https"], ...rest });

export const JOB_PAGES = [
  on("www.linkedin.com", { pathPrefix: "/jobs/" }),
  on(".naukri.com", { pathContains: "job-listings" }),
  on(".indeed.com", { pathPrefix: "/viewjob" }),
  on(".indeed.com", { queryContains: "vjk=" }),
  on(".monster.com", { pathContains: "job-openings" }),
  on(".foundit.in", { pathPrefix: "/job/" }),
  on("boards.greenhouse.io", { pathContains: "/jobs/" }),
  on("job-boards.greenhouse.io", { pathContains: "/jobs/" }),
  on("jobs.lever.co"),
];

// The icon lights here too: this is where Parakh can save your profile.
export const PROFILE_PAGES = [on(".linkedin.com", { pathPrefix: "/in/" })];
