import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_KEPT_BYTES, keepResume, readKeptResume, removeKeptResume } from "../../../src/tools/resume-file.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

test("keeps the file as it was, until it is removed", async () => {
  const storage = memoryStorage();
  const bytes = Uint8Array.from({ length: 70000 }, (_, at) => at % 256);
  assert.equal(await keepResume(storage, new File([bytes], "CV.PDF")), true);
  const kept = await readKeptResume(storage);
  assert.deepEqual([kept.name, kept.type], ["CV.PDF", "application/pdf"]);
  assert.deepEqual(new Uint8Array(Buffer.from(kept.data, "base64")), bytes);
  await removeKeptResume(storage);
  assert.equal(await readKeptResume(storage), null);
});

test("a file too big to keep also drops the older one", async () => {
  const storage = memoryStorage();
  await keepResume(storage, new File(["old"], "old.txt"));
  assert.equal(await keepResume(storage, new File([new Uint8Array(MAX_KEPT_BYTES + 1)], "big.pdf")), false);
  assert.equal(await readKeptResume(storage), null);
});
