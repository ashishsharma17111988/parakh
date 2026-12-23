import test from "node:test";
import assert from "node:assert/strict";
import { readPdfText } from "../../../src/resume/pdf-text.js";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { makePdf } from "../../helpers/make-files.js";
import { root } from "../../helpers/files.js";

// The legacy build runs in Node. The vendored browser build is tested in tests/e2e.
const legacy = join(root, "node_modules", "pdfjs-dist", "legacy", "build");
const load = async () => ({
  pdfjs: await import(pathToFileURL(join(legacy, "pdf.mjs")).href),
  workerUrl: pathToFileURL(join(legacy, "pdf.worker.mjs")).href,
});

test("reads text from a pdf", async () => {
  const r = await readPdfText(makePdf(["Asha Rao", "Backend engineer with Node.js and PostgreSQL"]), { load });
  assert.equal(r.ok, true, r.error);
  assert.match(r.text, /Asha Rao/);
  assert.match(r.text, /Node\.js and PostgreSQL/);
});

test("a pdf with no text says it may be a scan", async () => {
  const r = await readPdfText(makePdf([]), { load });
  assert.equal(r.ok, false);
  assert.match(r.error, /scan/);
});

test("garbage is a helpful error, not a crash", async () => {
  const r = await readPdfText(new TextEncoder().encode("not a pdf at all").buffer, { load });
  assert.equal(r.ok, false);
  assert.match(r.error, /paste/);
});
