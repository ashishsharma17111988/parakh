// Runs inside the web page through chrome.scripting.executeScript, so it must
// stay self contained: no imports and no outside variables. It prefers the
// main content area and falls back to the whole body.

// jobOnly: leave out what is on a job page besides the job, such as sidebars and
// other openings, so their skills are not counted against this one.
export function extractPageText(jobOnly) {
  const MIN = 200;
  // A short line that opens a list of other jobs.
  const OTHERS =
    /^\s*((similar|related|recommended)\s+(jobs|openings|positions|roles|opportunities)|(more|other)\s+(jobs|openings)|jobs\s+(you\s+(may|might)|similar)|people\s+also\s+(viewed|applied|considered)|you\s+(may|might)\s+(also\s+)?(like|be\s+interested))/i;
  const LONGEST_HEADING = 80;
  const main = document.querySelector("main, article, [role='main']");
  const mainText = main ? main.innerText.trim() : "";
  let root = mainText.length >= MIN ? main : document.body;
  const read = () => root.innerText.trim();
  const whole = read();
  let text = whole;
  if (jobOnly) {
    // LinkedIn lists other jobs beside the one that is open.
    const open = document.querySelector(".jobs-search__job-details, .job-view-layout");
    if (open && open.innerText.trim().length >= MIN) root = open;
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
    // Hidden only while the text is read, then put back.
    const before = others.map((one) => [one, one.getAttribute("style")]);
    for (const one of others) if (!one.querySelector("h1")) one.style.setProperty("display", "none", "important");
    const trimmed = read();
    for (const [one, style] of before) {
      one.getAttribute("style"); // Chrome drops a removal it has not caught up with
      if (style === null) one.removeAttribute("style");
      else one.setAttribute("style", style);
    }
    // Too little left means the guess was wrong.
    text = trimmed.length >= MIN ? trimmed : whole;
  }
  return { title: document.title, url: location.href, text };
}
