// Settings is a short list of rows. Each opens its own page, named in the
// address after the #, so Back works and a page can be linked to.

const TITLES = {
  home: "Settings",
  model: "AI model",
  details: "Your details",
  answers: "Saved answers",
  resume: "Your resume",
  linkedin: "LinkedIn profile",
  preferences: "Skills and preferences",
  notes: "What you wrote about skills",
  security: "Security and privacy",
  about: "About",
};

export const PAGES = Object.keys(TITLES).filter((page) => page !== "home");

export const pageTitle = (page) => TITLES[page];

export const pageFromHash = (hash) => (PAGES.includes(hash.slice(1)) ? hash.slice(1) : "home");

export function showPages(root, page) {
  for (const part of root.querySelectorAll("[data-page]")) part.hidden = !part.dataset.page.split(" ").includes(page);
}
