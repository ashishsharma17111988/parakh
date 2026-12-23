// What the tools learn during one run. A new one is made per run, so nothing
// leaks between runs. Later tools read it to check the model, for example
// match_skills checks quotes against the page text that get_job_page stored.

export function createRunState() {
  let pageText = null;
  let experienceYears = null;
  let match = null;

  return {
    setPageText(text) {
      pageText = text;
    },
    getPageText: () => pageText,

    setExperienceYears(years) {
      experienceYears = years;
    },
    getExperienceYears: () => experienceYears,

    setMatch(result) {
      match = result;
    },
    getMatch: () => match,
  };
}
