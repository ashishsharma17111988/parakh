import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "../../../src/ports/storage.js";

function fakeArea() {
  const data = {};
  return {
    data,
    async get(key) {
      return key in data ? { [key]: data[key] } : {};
    },
    async set(obj) {
      await new Promise((r) => setTimeout(r, 1));
      Object.assign(data, obj);
    },
  };
}

test("get and set round trip", async () => {
  const storage = createStorage(fakeArea());
  assert.equal(await storage.get("a"), undefined);
  await storage.set("a", 1);
  assert.equal(await storage.get("a"), 1);
});

test("update calls in a row do not overwrite each other", async () => {
  const storage = createStorage(fakeArea());
  await Promise.all([1, 2, 3, 4].map((n) => storage.update("list", (cur = []) => [...cur, n])));
  assert.deepEqual(await storage.get("list"), [1, 2, 3, 4]);
});

test("a failing update does not block later ones", async () => {
  const storage = createStorage(fakeArea());
  await assert.rejects(
    storage.update("k", () => {
      throw new Error("boom");
    }),
  );
  assert.equal(await storage.update("k", () => 5), 5);
});
