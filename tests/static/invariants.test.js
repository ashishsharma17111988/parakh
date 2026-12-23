// Static checks that keep the rules in AGENTS.md true as the code grows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { read, rel, root, walk } from "../helpers/files.js";

// Vendored third party code is checked separately below by hash.
const srcFiles = walk(join(root, "src"), (f) => /\.(js|html)$/.test(f) && !rel(f).startsWith("src/vendor/"));
const srcScripts = srcFiles.filter((f) => f.endsWith(".js"));
const manifest = JSON.parse(read(join(root, "src", "manifest.json")));

test("src contains no unsafe HTML sinks", () => {
  const banned = /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/;
  const hits = srcFiles.filter((f) => banned.test(read(f))).map(rel);
  assert.deepEqual(hits, [], "Build DOM with text nodes instead");
});

test("html files have no inline scripts or inline event handlers", () => {
  const html = srcFiles.filter((f) => f.endsWith(".html"));
  for (const file of html) {
    const text = read(file);
    assert.doesNotMatch(text, /<script(?![^>]*\bsrc=)/i, `${rel(file)} has an inline script`);
    assert.doesNotMatch(text, /\son[a-z]+\s*=/i, `${rel(file)} has an inline event handler`);
  }
});

test("only src/ports/openai.js may make network calls", () => {
  const network = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/;
  const hits = srcScripts
    .filter((f) => rel(f) !== "src/ports/openai.js")
    .filter((f) => network.test(read(f)))
    .map(rel);
  assert.deepEqual(hits, []);
});

test("the api key is only touched by the key store", () => {
  const hits = srcScripts.filter((f) => /["']apiKey["']/.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/background/key-store.js"]);
});

test("the OpenAI address appears only in the OpenAI port and the permission request", () => {
  const hits = srcScripts.filter((f) => /https:\/\/api\.openai\.com/.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/ports/openai.js", "src/ports/permissions.js"]);
});

test("permissions match the allow list (change them only with an ADR)", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "scripting", "storage"]);
  assert.deepEqual(manifest.optional_host_permissions, ["https://api.openai.com/*"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.optional_permissions, undefined);
});

test("extension pages use a strict content security policy", () => {
  const csp = manifest.content_security_policy.extension_pages;
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test("docs and source have no em or en dashes", () => {
  const files = [
    ...walk(join(root, "docs"), (f) => f.endsWith(".md")),
    ...walk(root, (f) => /^[^/\\]+\.md$/.test(rel(f))),
    ...srcFiles,
  ];
  const dash = /[\u2013\u2014]/;
  const hits = [...new Set(files)].filter((f) => dash.test(read(f))).map(rel);
  assert.deepEqual(hits, []);
});

test("vendored pdf.js matches the recorded hashes and has an ADR", () => {
  const dir = join(root, "src", "vendor", "pdfjs");
  const record = JSON.parse(read(join(dir, "VENDORED.json")));
  for (const [name, expected] of Object.entries(record.sha256)) {
    const actual = createHash("sha256").update(readFileSync(join(dir, name))).digest("hex");
    assert.equal(actual, expected, `${name} changed. Run npm run vendor:pdfjs and update ADR 0007.`);
  }
  assert.ok(walk(join(root, "docs", "decisions"), (f) => /0007.*\.md$/.test(f)).length === 1, "ADR 0007 is missing");
});

test("only the PDF reader loads the vendored library", () => {
  const hits = srcScripts.filter((f) => /vendor\//.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/resume/pdf-text.js"]);
});

test("the key wording in settings.html matches docs/product.md", () => {
  const wording = read("docs/product.md").match(/> (Your OpenAI key stays in this browser[^\n]*)/)?.[1];
  assert.ok(wording, "docs/product.md must hold the key wording");
  const html = read("src/settings/settings.html").replace(/\s+/g, " ");
  assert.ok(html.includes(wording), "settings.html must show the same key wording as docs/product.md");
});

test("the docs no longer claim stored data is unencrypted, and ADR 0008 exists", () => {
  for (const file of ["README.md", "docs/architecture.md", "AGENTS.md", "docs/product.md"]) {
    assert.doesNotMatch(read(file), /is not encrypted|does not encrypt/i, `${file} has stale wording`);
  }
  assert.ok(read("docs/decisions/0008-passphrase-vault.md").length > 0);
});
