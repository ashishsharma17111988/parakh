import test from "node:test";
import assert from "node:assert/strict";
import { formToProfile, parseLinkedInUrl, profileToForm, splitList } from "../../../src/settings/profile-form.js";

test("splitList trims, drops blanks and duplicates", () => {
  assert.deepEqual(splitList(" a, b\nc,, a "), ["a", "b", "c"]);
  assert.deepEqual(splitList(undefined), []);
});

test("only public linkedin profile addresses are accepted and cleaned", () => {
  assert.equal(
    parseLinkedInUrl("https://www.linkedin.com/in/asha-rao/?utm=1#x"),
    "https://www.linkedin.com/in/asha-rao/",
  );
  assert.equal(parseLinkedInUrl("https://in.linkedin.com/in/asha-rao"), "https://www.linkedin.com/in/asha-rao/");
  for (const bad of [
    "http://www.linkedin.com/in/a",
    "https://evil.com/in/a",
    "https://linkedin.com.evil.com/in/a",
    "https://www.linkedin.com/jobs/1",
    "https://www.linkedin.com/in/",
    "linkedin",
    "",
  ]) {
    assert.equal(parseLinkedInUrl(bad), null, bad);
  }
});

test("a valid form becomes a profile and round trips", () => {
  const r = formToProfile({
    resumeText: " My resume ",
    skills: "Node, SQL",
    locations: "Pune",
    workModes: ["remote", "bogus"],
    noticeDays: "30",
    linkedinUrl: "https://www.linkedin.com/in/asha",
    linkedinText: "",
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.profile.preferences, { locations: ["Pune"], workModes: ["remote"], noticePeriodDays: 30 });
  assert.deepEqual(profileToForm(r.profile), {
    resumeText: "My resume",
    linkedinText: "",
    linkedinUrl: "https://www.linkedin.com/in/asha/",
    skills: "Node, SQL",
    locations: "Pune",
    workModes: ["remote"],
    noticeDays: "30",
  });
});

test("bad input gives plain errors", () => {
  const r = formToProfile({ resumeText: "", skills: "", noticeDays: "-3", linkedinUrl: "https://example.com" });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
  assert.ok(r.errors.some((e) => /Notice period/.test(e)));
  assert.ok(r.errors.some((e) => /linkedin\.com\/in/.test(e)));
  assert.ok(r.errors.some((e) => /Add your resume/.test(e)));
});

test("an empty saved profile gives an empty form", () => {
  assert.deepEqual(profileToForm(undefined), {
    resumeText: "",
    linkedinText: "",
    linkedinUrl: "",
    skills: "",
    locations: "",
    workModes: [],
    noticeDays: "",
  });
});
