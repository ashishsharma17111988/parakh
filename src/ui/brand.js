// The bar at the top of every page: logo, name, tagline and the way to the
// other pages.

import { el, withChildren } from "./dom.js";

const PAGES = [
  ["tracker", "Tracker", "../tracker/tracker.html"],
  ["resume", "Resume", "../resume-page/resume.html"],
  ["settings", "Settings", "../settings/settings.html"],
];

// The menu starts hidden. A page shows it once Parakh is unlocked.
export function showMenu(host, unlocked) {
  host.querySelector("nav").hidden = !unlocked;
}

// The popup names itself with a heading and opens pages in new tabs.
export function renderBrandBar(host, { current = null, popup = false } = {}) {
  const name = withChildren(el(popup ? "h1" : "span", "Parakh", { class: "name" }));
  if (!popup) name.append(" ", el("small", "परख", { lang: "hi" }));
  const logo = withChildren(
    el("span", "", { class: "logo" }),
    el("img", "", { src: "../icons/logo.svg", alt: "" }),
    withChildren(el("span"), name, el("span", "Know your fit before you apply", { class: "tagline" })),
  );
  const links = PAGES.filter(([page]) => !popup || page !== "resume").map(([page, label, href]) => {
    const extra = popup ? { target: "_blank" } : page === current ? { "aria-current": "page" } : {};
    return el("a", label, { href, ...extra });
  });
  host.classList.add("bar");
  const nav = withChildren(el("nav", "", { hidden: "" }), ...links);
  host.replaceChildren(logo, nav);
}
