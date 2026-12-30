import { test } from "node:test";
import assert from "node:assert/strict";
import { openFillCache } from "../../../src/tools/fill-cache.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const open = { id: "p0", type: "textarea", label: "Why us?", options: [] };
const short = { id: "p1", type: "text", label: "Current title", options: [] };
const fields = [open, short];
const plan = [
  { id: "p0", value: "Because.", by: "draft" },
  { id: "p1", value: "Engineer", by: "ai" },
];

async function filled() {
  const session = memoryStorage();
  const cache = await openFillCache(session, { basis: "me", url: "https://a.example/1" });
  await cache.keep(fields, ["p0", "p1"], plan);
  return session;
}

const split = async (session, basis, url) => (await openFillCache(session, { basis, url })).split(fields);

test("a short answer is reused anywhere, an open one only on its page", async () => {
  const session = await filled();
  assert.equal((await split(session, "me", "https://a.example/1")).rest.length, 0);
  const elsewhere = await split(session, "me", "https://b.example/2");
  assert.deepEqual(elsewhere.plan, [plan[1]]);
  assert.deepEqual(elsewhere.rest, [open]);
});

test("a changed profile starts again", async () => {
  assert.equal((await split(await filled(), "new me", "https://a.example/1")).rest.length, 2);
});

test("points the person wrote make it a new question", async () => {
  const session = await filled();
  const cache = await openFillCache(session, { basis: "me", url: "https://a.example/1" });
  const framed = { ...open, points: "led 10 people" };
  assert.deepEqual(cache.split([framed]).rest, [framed]);
});
