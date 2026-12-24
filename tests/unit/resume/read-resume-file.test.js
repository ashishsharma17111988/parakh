import test from "node:test";
import assert from "node:assert/strict";
import { MAX_FILE_BYTES, readResumeFile } from "../../../src/resume/read-resume-file.js";
import { makeDocx, makePdf } from "../../helpers/make-files.js";

const file = (name, data) => new File([data], name);

test("routes by extension", async () => {
  assert.equal(
    (await readResumeFile(file("cv.txt", "Asha Rao\r\nNode.js developer for six years"))).text,
    "Asha Rao\nNode.js developer for six years",
  );
  assert.match((await readResumeFile(file("cv.docx", makeDocx(["Asha Rao, Node.js developer"])))).text, /Asha Rao/);
  const pdf = async () => ({ ok: true, text: "Asha Rao from a pdf reader" });
  assert.match((await readResumeFile(file("cv.PDF", makePdf(["x"])), { pdf })).text, /Asha Rao/);
});

test("helpful errors", async () => {
  assert.match((await readResumeFile(file("cv.doc", "x"))).error, /\.docx or PDF/);
  assert.match((await readResumeFile(file("cv.png", "x"))).error, /PDF, Word/);
  assert.match((await readResumeFile(file("cv.txt", "tiny"))).error, /almost no text/);
  assert.match((await readResumeFile({ name: "big.pdf", size: MAX_FILE_BYTES + 1 })).error, /5 MB/);
});
