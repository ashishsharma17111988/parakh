import { test } from "node:test";
import assert from "node:assert/strict";
import { matchBand, summarize } from "../../../src/tracker/summary.js";

test("scores fall into three bands", () => {
  assert.deepEqual(
    [0, 39, 40, 69, 70, 100].map((score) => matchBand(score).tone),
    ["low", "low", "fair", "fair", "good", "good"],
  );
});

test("counts by status and averages the scores", () => {
  const { total, average, counts } = summarize([
    { score: 82, status: "applied" },
    { score: 35, status: "saved" },
  ]);
  assert.deepEqual([total, average, counts.applied, counts.saved, counts.skipped], [2, 59, 1, 1, 0]);
  assert.equal(summarize([]).average, 0);
});

test("a job with no score is left out of the average and says so", () => {
  assert.equal(summarize([{ status: "saved", score: 80 }, { status: "saved" }]).average, 80);
  assert.equal(matchBand(undefined).label, "Not scored");
});
