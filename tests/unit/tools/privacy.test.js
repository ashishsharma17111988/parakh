import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, finishRun, newRun, traceCopy } from "../../../src/agent/run-view.js";
import { cleanLink, createHider, maskPatterns } from "../../../src/tools/privacy.js";

const RESUME = "Asha Rao\nasha.rao@example.com | +91 98765 43210\nSenior Engineer at Example Bank.";
const hide = createHider({
  details: { details: { currentEmployer: "Example Bank", city: "Pune" } },
  profile: { resumeText: RESUME, preferences: { locations: ["Bengaluru"] } },
});
const PERSONAL = /asha|rao\b|98765|Example Bank|Pune|sk-proj|tok_SECRET/i;

test("keys, contacts and ID numbers are masked by their shape", () => {
  const masked = maskPatterns(
    "sk-proj-abcdefgh12345678 xai-abcdefgh12345678 Bearer abc.def-ghi123 a.b+c@mail.co +1 415 555 0199 415-555-0199 9876543210 " +
      "123-45-6789 ABCDE1234F linkedin.com/in/asha-rao",
  );
  assert.doesNotMatch(masked, /abcdefgh|abc\.def|mail\.co|0199|9876543210|6789|ABCDE|asha-rao/);
});

test("dates, salaries and job numbers are left alone", () => {
  const text = "2019-06 - 2022-03, 1200000-1800000, job 4012345678, 5+ years, 60 days";
  assert.equal(maskPatterns(text), text);
});

test("an address loses tokens and personal details but still names the job", () => {
  const link = cleanLink(
    "https://jobs.example.com/view/4012345678?id=7&token=tok_SECRET99&email=asha@example.com&q=a%40b.co#x",
  );
  assert.equal(link, "https://jobs.example.com/view/4012345678?id=7&q=[email hidden]");
  assert.equal(cleanLink("not an address a@b.co"), "not an address [email hidden]");
});

test("the job keeps its places, and the model's own words lose them", () => {
  assert.equal(hide.job("Based in Bengaluru. Hi Asha Rao"), "Based in Bengaluru. Hi [name hidden]");
  assert.equal(
    hide.words("Asha works at Example Bank in Pune"),
    "[name hidden] works at [employer hidden] in [city hidden]",
  );
});

test("a heading is not taken for a name", () => {
  const plain = createHider({ profile: { resumeText: "Senior Software Engineer\nBuilt things." } });
  assert.equal(plain.words("Senior Software Engineer"), "Senior Software Engineer");
});

test("nothing personal reaches the trace from any kind of step", () => {
  const call = (id, name, args) => ({ type: "tool_call", id, name, arguments: args });
  const result = (id, name, value) => ({ type: "tool_result", id, name, result: value });
  const events = [
    { type: "model", step: 1, sent: 2, message: { content: "Asha Rao, asha.rao@example.com, Pune" } },
    call("a", "get_job_page", "{}"),
    result("a", "get_job_page", {
      ok: true,
      data: {
        title: "Job - asha.rao@example.com - Gmail",
        url: "https://x.example/1?token=tok_SECRET99",
        untrustedPageText: "Hi Asha Rao, we use SQL in Bengaluru.",
      },
    }),
    call("b", "calculate_experience", JSON.stringify({ roles: [{ title: "Engineer, Example Bank" }] })),
    result("b", "calculate_experience", { ok: false, error: "Asha Rao: sk-proj-abcdefgh12345678" }),
    call("c", "check_dealbreakers", "{broken Example Bank"),
    result("c", "check_dealbreakers", {
      ok: true,
      data: { results: [{ check: "location", status: "fail", detail: "Your preferred places are Pune." }] },
    }),
  ];
  const run = finishRun(
    events.reduce((all, event) => applyEvent(all, event, hide), newRun({ id: "r", startedAt: "2026-01-01" })),
    { status: "error", error: "No reply for asha.rao@example.com" },
    hide,
  );
  const card = {
    job: { title: "Asha Rao - Gmail", url: "https://x.example/1?token=tok_SECRET99" },
    posting: { title: "Engineer", company: "Acme" },
    match: { score: 40, matched: [] },
    requirements: [{ detail: "Pune" }],
  };
  const kept = traceCopy({ ...run, card }, hide);
  assert.doesNotMatch(JSON.stringify(kept), PERSONAL);
  assert.match(kept.steps[1].output, /we use SQL in Bengaluru/);
  assert.deepEqual(kept.card.match, { score: 40 });
  assert.equal(kept.card.posting.company, "Acme");
});
