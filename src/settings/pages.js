// Settings is a short list of rows. Each opens its own page, named in the
// address after the #, so Back works and a page can be linked to.

export const PAGES = ["model", "resume", "linkedin", "preferences", "notes", "security", "about"];

export const pageFromHash = (hash) => (PAGES.includes(hash.slice(1)) ? hash.slice(1) : "home");

export function showPages(root, page) {
  for (const part of root.querySelectorAll("[data-page]")) part.hidden = !part.dataset.page.split(" ").includes(page);
}
