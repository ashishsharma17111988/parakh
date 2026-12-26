import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APPLICATIONS_KEY,
  findFinished,
  MAX_APPLICATIONS,
  listApplications,
  removeApplication,
  saveApplication,
  setStatus,
} from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const job = (id, score, extra = {}) => ({ id, savedAt: "2026-01-01T00:00:00Z", url: null, title: id, score, ...extra });

test("lists by score, newest first on a tie", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("low", 10));
  await saveApplication(storage, job("old", 90));
  await saveApplication(storage, job("new", 90, { savedAt: "2026-02-01T00:00:00Z" }));
  assert.deepEqual(
    (await listApplications(storage)).map((entry) => entry.id),
    ["new", "old", "low"],
  );
});

test("saving again keeps status, and fields that were not given", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("a", 10, { company: "Acme", notMet: ["location"] }));
  await setStatus(storage, "a", "applied");
  const { saved, replaced } = await saveApplication(storage, job("a", 20, { company: undefined, notMet: undefined }));
  assert.equal(replaced, true);
  assert.equal(saved.score, 20);
  assert.equal(saved.status, "applied");
  assert.equal(saved.company, "Acme");
  assert.deepEqual(saved.notMet, ["location"]);
});

test("an unknown status is ignored and remove drops only that job", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("a", 1));
  await saveApplication(storage, job("b", 2));
  await setStatus(storage, "a", "hired!");
  await removeApplication(storage, "b");
  assert.deepEqual(
    storage.data[APPLICATIONS_KEY].map((entry) => [entry.id, entry.status]),
    [["a", "saved"]],
  );
});

test("a job that was only rated is skipped until the user picks it", async () => {
  const storage = memoryStorage();
  const status = async (options) => (await saveApplication(storage, job("a", 1), options)).saved.status;
  assert.equal(await status({ picked: false }), "skipped");
  assert.equal(await status(), "saved");
  assert.equal(await status({ picked: false }), "saved");
  await setStatus(storage, "a", "applied");
  assert.equal(await status(), "applied");
});

test("a full list drops the oldest skipped job, not a picked one", async () => {
  const picked = job("picked", 1, { status: "saved", url: null });
  const skipped = Array.from({ length: MAX_APPLICATIONS - 1 }, (_, n) =>
    job(`s${n}`, 1, { status: "skipped", url: null }),
  );
  const storage = memoryStorage({ [APPLICATIONS_KEY]: [...skipped, picked] });
  await saveApplication(storage, job("new", 1), { picked: false });
  const ids = (await listApplications(storage)).map((entry) => entry.id);
  assert.equal(ids.length, MAX_APPLICATIONS);
  assert.ok(ids.includes("picked") && ids.includes("new") && !ids.includes(`s${MAX_APPLICATIONS - 2}`));
});

test("a closed career page that names nothing is still known by the address it was seen at", async () => {
  const career =
    "https://careers.greyorange.com/greyorange/jobview/technical-manager-gurugram-hq-20251222?source=linkedin";
  const page = { url: career, title: "Careers", text: "This job is no longer accepting applications." };
  const posting = {
    id: "a",
    title: "Technical Manager",
    company: "GreyOrange",
    status: "closed",
    url: "https://www.linkedin.com/jobs/view/1",
  };
  assert.equal(findFinished([{ ...posting, closedUrl: career }], page)?.id, "a");
  // Marked before the address was kept: the address itself names the job and the company.
  assert.equal(findFinished([posting], page)?.id, "a");
  assert.equal(findFinished([{ ...posting, company: "Other" }], page), null);
  assert.equal(findFinished([{ ...posting, title: "Product Manager" }], page), null);
  assert.equal(findFinished([{ ...posting, title: "Manage" }], page), null);
});
