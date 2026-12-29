import test from "node:test";
import assert from "node:assert/strict";
import { createCaptureLinkedIn } from "../../../src/background/capture-linkedin.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const text = "Asha Rao. Backend engineer. ".repeat(20);
const reader =
  (url, body = text) =>
  async () => ({ ok: true, data: { title: "t", url, text: body } });

test("saves the profile text next to the rest of the profile", async () => {
  const storage = memoryStorage({ profile: sampleProfile });
  const r = await createCaptureLinkedIn({
    loadPage: async () => {},
    readPage: reader("https://www.linkedin.com/in/asha?x=1"),
    storage,
  })();
  assert.equal(r.ok, true);
  assert.equal(storage.data.profile.linkedinText, text.trim());
  assert.equal(storage.data.profile.linkedinUrl, "https://www.linkedin.com/in/asha/");
  assert.deepEqual(storage.data.profile.skills, sampleProfile.skills);
});

test("works when no profile exists yet", async () => {
  const storage = memoryStorage();
  assert.equal(
    (
      await createCaptureLinkedIn({
        loadPage: async () => {},
        readPage: reader("https://www.linkedin.com/in/asha"),
        storage,
      })()
    ).ok,
    true,
  );
});

test("refuses other pages, thin pages and reader errors, saving nothing", async () => {
  const storage = memoryStorage();
  const run = (readPage) => createCaptureLinkedIn({ loadPage: async () => {}, readPage, storage })();
  assert.match((await run(reader("https://www.linkedin.com/jobs/view/1"))).error, /not a LinkedIn profile/);
  assert.match((await run(reader("https://example.com/in/asha"))).error, /not a LinkedIn profile/);
  assert.match((await run(reader("https://www.linkedin.com/in/asha", "Loading"))).error, /almost no text/);
  assert.deepEqual(await run(async () => ({ ok: false, error: "nope" })), { ok: false, error: "nope" });
  assert.equal(storage.data.profile, undefined);
});

test("reads the profile again after loading it, and scrolls no other page", async () => {
  const storage = memoryStorage();
  let loaded = 0;
  const on = (address) =>
    createCaptureLinkedIn({
      readPage: () => reader(address, loaded ? `${text}\nExperience\nGlobex` : "Loading")(),
      loadPage: async () => loaded++,
      storage,
    })();
  await on("https://example.com/in/asha");
  assert.equal(loaded, 0);
  assert.equal((await on("https://www.linkedin.com/in/asha")).ok, true);
  assert.match(storage.data.profile.linkedinText, /Experience\nGlobex/);
});
