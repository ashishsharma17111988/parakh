import { test } from "node:test";
import assert from "node:assert/strict";
import { ownSections } from "../../../src/tools/linkedin-text.js";

const page = [
  "Asha Rao",
  "Engineering manager",
  "About",
  "I build teams.",
  "Activity",
  "Asha Rao posted this",
  "Ten things I learned about Java",
  "Experience",
  "Manager at Globex",
  "Led a Python team.",
  "Licenses & certifications",
  "Certified Scrum Master",
  "Skills",
  "Python",
  "Projects",
  "A Spring Boot side project",
  "Who your viewers also viewed",
  "A Java lead",
  "Interests",
  "Spring Boot Developers group",
  "More profiles for you",
  "Java architect at Acme",
].join("\n");

test("keeps the person's own sections and drops posts and other people", () => {
  const kept = ownSections(page);
  for (const mine of ["Engineering manager", "I build teams.", "Manager at Globex", "Certified Scrum Master", "Python"])
    assert.ok(kept.includes(mine), mine);
  assert.doesNotMatch(kept, /Java|Spring Boot|posted/);
});

test("text without LinkedIn's headings is left as it is", () => {
  assert.equal(
    ownSections("Backend engineer.\nMy activity includes Java."),
    "Backend engineer.\nMy activity includes Java.",
  );
});

// The footer has an "About" link, which is not the person's About section.
test("drops LinkedIn's footer and the buttons on your own profile", () => {
  const kept = ownSections(
    [
      "Asha Rao",
      "Engineering manager",
      "Contact info",
      "Open to",
      "Add section",
      "Enhance profile",
      "Get started",
      "About",
      "I build teams.",
      "",
      "About",
      "",
      "Accessibility",
      "Talent Solutions",
      "Safety Center",
      "Visit our Help Center.",
      "Select language",
      "Deutsch (German)",
    ].join("\n"),
  );
  assert.equal(kept.trim(), "Asha Rao\nEngineering manager\nAbout\nI build teams.");
});
