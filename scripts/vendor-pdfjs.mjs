// Copies the PDF reader into src/vendor and records file hashes. Run it after
// changing the pdfjs-dist version: npm run vendor:pdfjs. A static test checks
// the hashes so a changed vendored file cannot slip in unnoticed.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const from = join("node_modules", "pdfjs-dist");
const to = join("src", "vendor", "pdfjs");
// The legacy build, because the other one needs a newer Chrome than the manifest asks for.
const files = [
  ["legacy/build/pdf.min.mjs", "pdf.min.mjs"],
  ["legacy/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["LICENSE", "LICENSE"],
];

mkdirSync(to, { recursive: true });
const hashes = {};
for (const [source, name] of files) {
  copyFileSync(join(from, source), join(to, name));
  hashes[name] = createHash("sha256")
    .update(readFileSync(join(to, name)))
    .digest("hex");
}
const version = JSON.parse(readFileSync(join(from, "package.json"), "utf8")).version;
writeFileSync(
  join(to, "VENDORED.json"),
  `${JSON.stringify({ package: "pdfjs-dist", version, sha256: hashes }, null, 2)}\n`,
);
console.log(`Vendored pdfjs-dist ${version}`);
