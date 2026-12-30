// Presses the button that gives a form one more set of boxes for a job or a
// college (ADR 0029). It runs inside the web page through
// chrome.scripting.executeScript, so it must stay self contained.

// kind: "experience" or "education". True when there is such a button, which is
// pressed unless onlyLook.
export function pressAddEntry(kind, onlyLook) {
  const SECTIONS = {
    experience: /\b(experience|employment|work history)\b/i,
    education: /\b(education|academic)\b/i,
  };
  const NOUNS = {
    experience: /\b(experience|employment|job|position)\b/i,
    education: /\b(education|school|college|degree|qualification)\b/i,
  };
  const ADDS =
    /^(\+|(\+\s*)?add( (another|more|new))?( (work experience|experience|employment|job|position|education|school|college|degree|qualification))?)$/i;

  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim();
  const byIds = (ids) =>
    clean(
      (ids ?? "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" "),
    );
  const groupName = (node) =>
    clean(node.querySelector(":scope > legend")?.textContent) ||
    byIds(node.getAttribute("aria-labelledby")) ||
    clean(node.getAttribute("aria-label"));
  const kindOf = (words) => Object.keys(SECTIONS).find((one) => SECTIONS[one].test(words));

  // The section a plain "Add" sits in: a group round it, else the heading above it.
  function sectionOf(button) {
    for (let node = button.parentElement; node; node = node.parentElement) {
      if (!node.matches("fieldset, section, [role='group'], [role='region']")) continue;
      const named = kindOf(groupName(node));
      if (named) return named;
    }
    const above = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6, [role='heading']")].findLast(
      (heading) => heading.compareDocumentPosition(button) & window.Node.DOCUMENT_POSITION_FOLLOWING,
    );
    return above && kindOf(above.textContent);
  }

  function adds(button) {
    const words = clean(button.textContent) || clean(button.getAttribute("aria-label"));
    if (!ADDS.test(words)) return false;
    const said = `${words} ${button.getAttribute("aria-label") ?? ""}`;
    const noun = Object.keys(NOUNS).find((one) => NOUNS[one].test(said));
    return (noun ?? sectionOf(button)) === kind;
  }

  // One that could send a form or open another page is never pressed.
  const safe = (button) =>
    !button.disabled &&
    button.getAttribute("aria-disabled") !== "true" &&
    button.checkVisibility() &&
    !(button.type === "submit" && button.closest("form")) &&
    !(button.tagName === "A" && !["#", null].includes(button.getAttribute("href")));

  // While a pop-up window is open, only its own buttons are on offer.
  const place = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document;
  const found = [...place.querySelectorAll("button, [role='button'], a")].findLast(
    (button) => safe(button) && adds(button),
  );
  if (!onlyLook) found?.click();
  return Boolean(found);
}
