import { test } from "node:test";
import assert from "node:assert/strict";
import { createSuggestLine } from "../../../src/background/suggest-line.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const job = { id: "j1", score: 40, savedAt: "2026-01-01", missingSkills: [{ skill: "kubernetes" }] };
const make = (suggest = async (body) => ({ line: "L", sent: body }), jobs = [job]) => {
  const storage = memoryStorage();
  storage.data.applications = jobs;
  const ask = createSuggestLine({
    storage,
    server: { suggest },
    clock: { now: () => new Date("2026-01-02T00:00:00Z") },
  });
  return (input) => ask({ jobId: "j1", ...input });
};

test("sends a missing skill and the trimmed description", async () => {
  const { data } = await make()({ skill: "kubernetes", done: "  Ran it at Globex  " });
  assert.deepEqual(data.sent, { skill: "kubernetes", done: "Ran it at Globex" });
});

test("refuses other skills, thin descriptions and no saved job", async () => {
  assert.match((await make()({ skill: "rust", done: "Ran it at Globex" })).error, /Review the job again/);
  assert.match((await make()({ skill: "kubernetes", done: "yes" })).error, /10 to 500/);
  assert.equal((await make(undefined, [])({ skill: "kubernetes", done: "Ran it at Globex" })).ok, false);
});

test("passes on the server's reason", async () => {
  const failing = make(async () => {
    throw new Error("The draft added a number.");
  });
  assert.deepEqual(await failing({ skill: "kubernetes", done: "Ran it at Globex" }), {
    ok: false,
    error: "The draft added a number.",
  });
});

test("keeps what was written, even when no line comes back", async () => {
  const storage = memoryStorage();
  storage.data.applications = [job];
  const failing = createSuggestLine({
    storage,
    server: {
      suggest: async () => {
        throw new Error("no");
      },
    },
    clock: { now: () => new Date("2026-01-02T00:00:00Z") },
  });
  await failing({ jobId: "j1", skill: "kubernetes", done: "Ran it at Globex" });
  await failing({ jobId: "j1", skill: "kubernetes", done: "Ran it at Globex for two years" });
  assert.deepEqual(storage.data.skillNotes, [
    { skill: "kubernetes", done: "Ran it at Globex for two years", savedAt: "2026-01-02T00:00:00.000Z" },
  ]);
});
