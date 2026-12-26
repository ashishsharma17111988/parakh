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

// The browser closes it on a click outside or Esc.
function menu(links) {
  const button = el("button", "\u2630", {
    class: "menu",
    type: "button",
    "aria-label": "Menu",
    popovertarget: "app-menu",
  });
  return [button, withChildren(el("div", "", { class: "menu-list", id: "app-menu", popover: "" }), ...links)];
}

// The popup names itself with a heading and opens pages in new tabs. With
// inline it has the width to spell its links out.
export function renderBrandBar(host, { current = null, popup = false, inline = false } = {}) {
  const name = withChildren(el(popup ? "h1" : "span", "Parakh", { class: "name" }));
  if (!popup) name.append(" ", el("small", "परख", { lang: "hi" }));
  const logo = withChildren(
    el("span", "", { class: "logo" }),
    el("img", "", { src: "../icons/logo.svg", alt: "" }),
    withChildren(el("span"), name, el("span", "Know your fit before you apply", { class: "tagline" })),
  );
  const links = PAGES.map(([page, label, href]) => {
    const extra = popup ? { target: "_blank" } : page === current ? { "aria-current": "page" } : {};
    return el("a", label, { href, ...extra });
  });
  host.classList.add("bar");
  // The popup is narrow, so its links sit behind a menu button.
  const nav = withChildren(el("nav", "", { hidden: "" }), ...(popup && !inline ? menu(links) : links));
  host.replaceChildren(logo, nav);
}
