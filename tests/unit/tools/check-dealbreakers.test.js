import test from "node:test";
import assert from "node:assert/strict";
import { createCheckDealbreakersTool } from "../../../src/tools/check-dealbreakers.js";
import { createRunState } from "../../../src/agent/run-state.js";
import { jobText, memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

function make({ profile = sampleProfile, years = 6 } = {}) {
  const runState = createRunState();
  runState.setPageText(jobText);
  if (years !== null) runState.setExperienceYears(years);
  return createCheckDealbreakersTool({ storage: memoryStorage(profile ? { profile } : {}), runState });
}

test("each requirement is checked on its own", async () => {
  const r = await make().run({
    experience: { minYears: 5, evidence: "We need 5+ years of experience" },
    location: { places: ["Bengaluru"], evidence: "Acme, Bengaluru" },
    workMode: { mode: "hybrid", evidence: "Hybrid role" },
    noticePeriod: { maxDays: 30, evidence: "Notice period up to 30 days" },
  });
  const by = Object.fromEntries(r.data.results.map((x) => [x.check, x.status]));
  assert.deepEqual(by, { experience: "pass", location: "pass", workMode: "pass", noticePeriod: "fail" });
  assert.equal(r.data.allClear, false);
});

test("experience fails when years are short", async () => {
  const r = await make({ years: 3 }).run({ experience: { minYears: 5, evidence: "We need 5+ years of experience" } });
  assert.equal(r.data.results[0].status, "fail");
});

test("unverified quotes are reported and do not fail the check", async () => {
  const r = await make().run({ workMode: { mode: "onsite", evidence: "Fully onsite in the office" } });
  assert.equal(r.data.results[0].status, "unverified");
  assert.equal(r.data.allClear, true);
});

test("missing preferences give unknown", async () => {
  const profile = { ...sampleProfile, preferences: {} };
  const r = await make({ profile }).run({ workMode: { mode: "hybrid", evidence: "Hybrid role" } });
  assert.equal(r.data.results[0].status, "unknown");
});

test("errors are helpful", async () => {
  assert.match((await make().run({})).error, /at least one/);
  assert.match((await make({ years: null }).run({ experience: { minYears: 5, evidence: "We need 5+ years" } })).error, /calculate_experience/);
  assert.match((await make({ profile: null }).run({ workMode: { mode: "hybrid", evidence: "Hybrid role" } })).error, /settings/);
});
