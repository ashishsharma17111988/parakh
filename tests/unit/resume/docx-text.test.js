import test from "node:test";
import assert from "node:assert/strict";
import { readDocxText, xmlToText } from "../../../src/resume/docx-text.js";
import { makeDocx, makeZip } from "../../helpers/make-files.js";

test("reads paragraphs from a deflated docx", async () => {
  const r = await readDocxText(makeDocx(["Asha Rao", "Backend engineer, Node.js &amp; SQL"]));
  assert.deepEqual(r, { ok: true, text: "Asha Rao\nBackend engineer, Node.js & SQL" });
});

test("reads a stored (uncompressed) entry", async () => {
  const r = await readDocxText(makeDocx(["Hello there"], { stored: true }));
  assert.equal(r.text, "Hello there");
});

test("xmlToText handles tabs, breaks, entities and ignores other markup", () => {
  const xml =
    "<w:p><w:r><w:t>A</w:t><w:tab/><w:t>B &#169; &lt;x&gt;</w:t><w:br/><w:t>C</w:t></w:r></w:p><w:p><w:instrText>HIDDEN</w:instrText></w:p>";
  assert.equal(xmlToText(xml), "A\tB \u00a9 <x>\nC");
});

test("files that are not docx give a helpful error", async () => {
  for (const bytes of [
    new TextEncoder().encode("plain text").buffer,
    makeZip({ "other.xml": "<a/>" }),
    new ArrayBuffer(0),
  ]) {
    const r = await readDocxText(bytes);
    assert.equal(r.ok, false);
    assert.match(r.error, /\.docx/);
  }
});

test("a zip bomb is refused, not inflated", async () => {
  const r = await readDocxText(makeZip({ "word/document.xml": "a".repeat(25 * 1024 * 1024) }));
  assert.equal(r.ok, false);
  assert.match(r.error, /could not read/);
});
