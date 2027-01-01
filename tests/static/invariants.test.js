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

test("only src/ports/agent-server.js may make network calls", () => {
  const network = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/;
  const hits = srcScripts
    // toolbar-icon.js reads the extension's own icon files, checked below.
    .filter(
      (f) =>
        ![
          "src/ports/agent-server.js",
          // Hands the browser engine its way out to the AI service (ADR 0028).
          "src/ports/agent.js",
          "src/ports/toolbar-icon.js",
        ].includes(rel(f)),
    )
    .filter((f) => network.test(read(f)))
    .map(rel);
  assert.deepEqual(hits, []);
});

test("the icon loader only reads files inside the extension", () => {
  const source = read(join(root, "src", "ports", "toolbar-icon.js"));
  assert.deepEqual(source.match(/fetch\([^)]*\)/g), ["fetch(chromeApi.runtime.getURL(`icons/icon${size}.png`)"]);
});

test("the form filler clicks only the choice it is making, and never submits", () => {
  const source = read(join(root, "src", "ports", "form-fields.js"));
  assert.match(read(join(root, "src", "ports", "fill-panel.js")), /if \(!event\.isTrusted\) return/);
  // The only clicks allowed, each on a choice the person made (ADR 0024): a radio
  // option or a Yes or No button that cannot send a form, a tick box of a
  // tick-all question, a row of a dropdown or of a box's suggestions, and the button that opens a
  // dropdown, when it cannot send a form. The end to end tests check what each
  // lands on.
  assert.ok(source.includes('choice.form && choice.type !== "button"'));
  assert.ok(source.includes('if (!opener.form || opener.type === "button") opener.click();'));
  const allowed = ["choice.click()", "box.click()", "row.click()", "opener.click()"];
  for (const click of allowed) assert.equal(source.split(click).length, 2);
  assert.doesNotMatch(
    allowed.reduce((rest, click) => rest.replace(click, ""), source),
    /\.click\(|\.submit\(|requestSubmit|KeyboardEvent|"submit"\)/,
  );
});

test("an entry button is pressed only if it cannot send a form or open another page", () => {
  const source = read(join(root, "src", "ports", "add-entry.js"));
  // ADR 0029.
  assert.ok(source.includes('button.type === "submit" && button.closest("form")'));
  assert.ok(source.includes('button.tagName === "A" && !["#", null].includes(button.getAttribute("href"))'));
  assert.deepEqual(source.match(/\w+\??\.click\(\)/g), ["found?.click()"]);
  assert.doesNotMatch(source, /\.submit\(|requestSubmit|KeyboardEvent/);
});

test("a check presses only what opens more of the job", () => {
  const source = read(join(root, "src", "ports", "extract-page.js"));
  // ADR 0027: no links, and no button that would send a form.
  assert.ok(source.includes('control.tagName === "A" && !["#", null].includes(control.getAttribute("href"))'));
  assert.ok(source.includes('control.type === "submit" && control.closest("form")'));
  assert.deepEqual(source.match(/\w+\??\.click\(\)/g), ["control.click()"]);
  assert.doesNotMatch(source, /\.submit\(|requestSubmit|KeyboardEvent/);
});

// The browser engine's model client is the one place that may (ADR 0028).
test("only the browser engine's model client holds a key for OpenAI or calls it", () => {
  const hits = srcScripts.filter((f) => /api\.openai\.com|authorization/i.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/engine/model/openai.js"]);
});

test("only the engine switch starts the browser engine", () => {
  const imports = /from\s+"[^"]*\/engine\//;
  const hits = srcScripts.filter((f) => !rel(f).startsWith("src/engine/") && imports.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/ports/agent.js"]);
});

test("permissions match the allow list (change them only with an ADR)", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "declarativeContent", "scripting", "storage"]);
  assert.deepEqual(manifest.host_permissions, ["http://127.0.0.1/*"]);
  // Asked for only when the person turns on following to company sites (ADR 0017).
  assert.deepEqual(manifest.optional_host_permissions, ["http://*/*", "https://*/*"]);
  assert.equal(manifest.content_scripts, undefined);
  // The floating icon frames the popup. A new address each session keeps sites from guessing it (ADR 0019).
  assert.deepEqual(manifest.web_accessible_resources, [
    {
      resources: ["popup/popup.html", "icons/icon48.png"],
      matches: ["http://*/*", "https://*/*"],
      use_dynamic_url: true,
    },
  ]);
  assert.equal(manifest.optional_permissions, undefined);
});

test("the manifest and package.json say the same version", () => {
  assert.equal(manifest.version, JSON.parse(read(join(root, "package.json"))).version);
});

test("extension pages use a strict content security policy", () => {
  const csp = manifest.content_security_policy.extension_pages;
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test("the name and summary fit the Chrome Web Store", () => {
  assert.ok(manifest.name.length <= 75);
  assert.ok(manifest.description.length <= 132);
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
    const actual = createHash("sha256")
      .update(readFileSync(join(dir, name)))
      .digest("hex");
    assert.equal(actual, expected, `${name} changed. Run npm run vendor:pdfjs and update ADR 0007.`);
  }
  assert.ok(walk(join(root, "docs", "decisions"), (f) => /0007.*\.md$/.test(f)).length === 1, "ADR 0007 is missing");
});

test("only the PDF reader loads the vendored library", () => {
  const hits = srcScripts.filter((f) => /vendor\//.test(read(f))).map(rel);
  assert.deepEqual(hits, ["src/resume/pdf-text.js"]);
});

test("the privacy wording in settings.html matches docs/product.md, for both engines", () => {
  const product = read("docs/product.md");
  const server = product.match(/> (Reviews run on the Parakh server[^\n]*)/)?.[1];
  const browser = [...product.matchAll(/^> - (.+)$/gm)].map(([, item]) => item);
  assert.ok(server && browser.length, "docs/product.md must hold the privacy wording of both engines");
  const html = read("src/settings/settings.html").replace(/\s+/g, " ");
  const missing = [server, ...browser].filter((wording) => !html.includes(wording));
  assert.deepEqual(missing, [], "settings.html must show the same wording as docs/product.md");
});

test("the privacy policy that settings links to is in the repository", () => {
  const path = read("src/settings/settings.html").match(/parakh\/blob\/main\/(docs\/[\w-]+\.md)/)?.[1];
  assert.match(read(path), /^# Parakh privacy policy/);
});

test("the docs no longer claim stored data is unencrypted, and ADR 0008 exists", () => {
  for (const file of ["README.md", "docs/architecture.md", "AGENTS.md", "docs/product.md"]) {
    assert.doesNotMatch(read(file), /is not encrypted|does not encrypt/i, `${file} has stale wording`);
  }
  assert.ok(read("docs/decisions/0008-passphrase-vault.md").length > 0);
});

// Parakh in a tab is the popup under a name websites cannot frame.
test("the tab view's page is the popup's page", () => {
  const html = (name) => read(join(root, "src", "popup", name));
  assert.equal(html("tab.html"), html("popup.html"));
});

// The browser blocks it, with an error, in the panel on a page.
test("no page uses the autofocus attribute", () => {
  const hits = srcFiles.filter((f) => f.endsWith(".html") && /\bautofocus\b/.test(read(f))).map(rel);
  assert.deepEqual(hits, []);
});
