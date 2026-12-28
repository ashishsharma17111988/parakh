// Runs inside the web page through chrome.scripting.executeScript, so it must
// stay self contained: no imports and no outside variables. It prefers the
// main content area and falls back to the whole body.

// jobOnly: leave out what is on a job page besides the job, such as sidebars and
// other openings, so their skills are not counted against this one.
// jobOnly, for a check: press "See more" and the like so the whole job is read,
// and leave out what is on the page besides the job, such as sidebars and other
// openings, so their skills are not counted against this one. Then it returns a
// promise, and `cut` says part of the job still could not be opened.
export function extractPageText(jobOnly) {
  const MIN = 200;
  // A short line that opens a list of other jobs.
  const OTHERS =
    /^\s*((similar|related|recommended)\s+(jobs|openings|positions|roles|opportunities)|(more|other)\s+(jobs|openings)|jobs\s+(you\s+(may|might)|similar)|people\s+also\s+(viewed|applied|considered)|you\s+(may|might)\s+(also\s+)?(like|be\s+interested))/i;
  const LONGEST_HEADING = 80;
  // What a control that opens the rest of a text says, and nothing longer.
  const MORE =
    /^(((\u2026|\.{3})\s*)?((see|read|show|view)\s+more|(see|read|show|view)\s+(the\s+)?(full|whole|complete|entire)\s+(job\s+)?(description|details)|expand(\s+(all|more|description))?)(\s*(\u2026|\.{3}|[\u203a\u00bb\u25bc\u25be+]))?|(\u2026|\.{3})(\s*more)?)$/i;
  // What it says once opened.
  const LESS = /^((see|read|show|view)\s+less|show\s+fewer|collapse)(\s*[\u25b2\u25b4])?$/i;
  const MOST_PRESSES = 5;
  const OPENING_MS = 600;
  const main = document.querySelector("main, article, [role='main']");
  const mainText = main ? main.innerText.trim() : "";
  let root = mainText.length >= MIN ? main : document.body;
  const read = () => root.innerText.trim();
  const page = (text) => ({ title: document.title, url: location.href, text });
  if (!jobOnly) return page(read());

  // LinkedIn lists other jobs beside the one that is open.
  const open = document.querySelector(".jobs-search__job-details, .job-view-layout");
  if (open && open.innerText.trim().length >= MIN) root = open;

  function beside() {
    const aside = "aside, nav, footer, [role='complementary'], [role='navigation']";
    const listed = "[class*='similar' i], [id*='similar' i], [class*='related-jobs' i]";
    const others = [...root.querySelectorAll(`${aside}, ${listed}`)];
    // Sites do not all use heading tags, so any short line can head the list.
    for (const heading of root.querySelectorAll("h2, h3, h4, h5, h6, div, p, span, strong")) {
      const words = heading.textContent.trim();
      if (words.length > LONGEST_HEADING || !OTHERS.test(words)) continue;
      // Out to the last wrapper holding only the heading, so the list is beside it.
      let top = heading;
      while (top.parentElement !== root && top.parentElement.textContent.trim() === words) top = top.parentElement;
      for (let next = top; next; next = next.nextElementSibling) others.push(next);
    }
    return others;
  }

  // The visible controls in the job whose words match.
  function controlsSaying(pattern) {
    const others = beside();
    const found = new Set();
    for (const node of root.querySelectorAll("button, [role='button'], a, span, div")) {
      if (!pattern.test((node.innerText ?? "").trim())) continue;
      const control = node.closest("button, a, [role='button']") ?? node;
      // Plain words such as a trailing "..." are not a control.
      const clickable = control !== node || /^(A|BUTTON)$/.test(node.tagName) || node.getAttribute("role") === "button";
      if (!clickable && window.getComputedStyle(node).cursor !== "pointer") continue;
      if (control.getClientRects().length === 0 || control.getAttribute("aria-expanded") === "true") continue;
      if (!others.some((other) => other.contains(control))) found.add(control);
    }
    return [...found];
  }

  // Never a link to somewhere, nor a button that would send a form.
  const mayPress = (control) =>
    !control.disabled &&
    !(control.tagName === "A" && !["#", null].includes(control.getAttribute("href"))) &&
    !(control.tagName === "BUTTON" && control.type === "submit" && control.closest("form"));

  function withoutOthers() {
    const whole = read();
    // Hidden only while the text is read, then put back.
    const others = beside().filter((one) => !one.querySelector("h1"));
    const before = others.map((one) => [one, one.getAttribute("style")]);
    for (const one of others) one.style.setProperty("display", "none", "important");
    const trimmed = read();
    for (const [one, style] of before) {
      one.getAttribute("style"); // Chrome drops a removal it has not caught up with
      if (style === null) one.removeAttribute("style");
      else one.setAttribute("style", style);
    }
    // Too little left means the guess was wrong.
    return trimmed.length >= MIN ? trimmed : whole;
  }

  async function openThenRead() {
    const short = read().length;
    const pressed = controlsSaying(MORE).filter(mayPress).slice(0, MOST_PRESSES);
    for (const control of pressed) control.click();
    if (pressed.length) await new Promise((done) => setTimeout(done, OPENING_MS));
    // Once the job has opened, a "more" left elsewhere on the page says nothing about it.
    const opened = read().length > short || controlsSaying(LESS).length > 0;
    return { ...page(withoutOthers()), cut: !opened && controlsSaying(MORE).length > 0 };
  }
  return openThenRead();
}
