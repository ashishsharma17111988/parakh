import { test } from "node:test";
import assert from "node:assert/strict";
import { createRemoteReview } from "../../../src/background/remote-review.js";
import { jobText, memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const page = { ok: true, data: { title: "Job", url: "https://x.example/1", text: jobText } };
const profile = { ...sampleProfile, linkedinUrl: "https://www.linkedin.com/in/someone" };

function setup(answers, { sleep = async () => {} } = {}) {
  const sent = { added: [], cancelled: [] };
  const server = {
    add: async (review) => (sent.added.push(review), { id: "j1" }),
    get: async () => {
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    cancel: async (id) => void sent.cancelled.push(id),
  };
  const run = createRemoteReview({ server, storage: memoryStorage({ profile }), sleep });
  return { run, sent };
}

test("sends the page and profile, then passes each event on once", async () => {
  const { run, sent } = setup([
    { status: "queued", events: [] },
    { status: "running", events: [{ n: 1 }] },
    { status: "done", events: [{ n: 1 }, { n: 2 }], error: null },
  ]);
  const events = [];
  const result = await run({ page, onStep: (event) => events.push(event.n), signal: new AbortController().signal });
  assert.deepEqual(result, { status: "done", error: null });
  assert.deepEqual(events, [1, 2]);
  assert.equal(sent.added[0].page.text, jobText);
  assert.equal(sent.added[0].maxCalls, 10);
  assert.ok(sent.added[0].page.spotted.length > 0, "what the quick check found goes along");
  assert.equal(sent.added[0].profile.resumeText, sampleProfile.resumeText);
  assert.ok(!JSON.stringify(sent.added[0]).includes("linkedin.com/in/"), "the LinkedIn address is not sent");
});

test("cancelling tells the server to stop", async () => {
  const abort = new AbortController();
  const { run, sent } = setup([{ status: "running", events: [] }], { sleep: async () => abort.abort() });
  assert.deepEqual(await run({ page, onStep: () => {}, signal: abort.signal }), { status: "cancelled" });
  assert.deepEqual(sent.cancelled, ["j1"]);
});

test("a server problem ends the review with its message", async () => {
  const { run } = setup([new Error("The Parakh server is not running.")]);
  const result = await run({ page, onStep: () => {}, signal: new AbortController().signal });
  assert.deepEqual(result, { status: "error", error: "The Parakh server is not running." });
});
