// Static checks that keep the rules in AGENTS.md true as the code grows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { read, rel, root, walk } from "../helpers/files.js";

const srcFiles = walk(join(root, "src"), (f) => /\.(js|html)$/.test(f));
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

test("the OpenAI address appears only in the OpenAI port", () => {
  const hits = srcScripts.filter((f) => /api\.openai\.com/.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/ports/openai.js"]);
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
