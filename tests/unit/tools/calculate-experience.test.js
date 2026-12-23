import test from "node:test";
import assert from "node:assert/strict";
import { createCalculateExperienceTool } from "../../../src/tools/calculate-experience.js";
import { createRunState } from "../../../src/agent/run-state.js";

const clock = { now: () => new Date("2026-06-15T00:00:00Z") };
const make = () => {
  const runState = createRunState();
  return { runState, tool: createCalculateExperienceTool({ clock, runState }) };
};

test("counts months inclusively and merges overlaps", () => {
  const { tool, runState } = make();
  const r = tool.run({ roles: [
    { start: "2018-01", end: "2019-12" },
    { start: "2019-06", end: "2020-12" },
    { start: "2022-01", end: "2022-12" },
  ] });
  assert.equal(r.ok, true);
  assert.equal(r.data.months, 36 + 12);
  assert.equal(r.data.years, 4);
  assert.equal(r.data.ranges.length, 2);
  assert.equal(runState.getExperienceYears(), 4);
});

test("present uses the injected clock", () => {
  const { tool } = make();
  const r = tool.run({ roles: [{ start: "2026-01", end: "present" }] });
  assert.equal(r.data.months, 6);
});

test("errors say what to fix", () => {
  const { tool, runState } = make();
  assert.match(tool.run({ roles: [{ title: "Dev", start: "2020-5", end: "2021-01" }] }).error, /"Dev".*2019-06/);
  assert.match(tool.run({ roles: [{ start: "2021-01", end: "2020-01" }] }).error, /after end/);
  assert.match(tool.run({ roles: [{ start: "2020-01", end: "2027-01" }] }).error, /future/);
  assert.match(tool.run({ roles: [{ start: "2020-01", end: "soon" }] }).error, /present/);
  assert.equal(runState.getExperienceYears(), null);
});
