// The browser engine asks for access to the chosen service only, and its build
// asks for no server address (ADR 0028).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { useEngine } from "../../../scripts/engine.mjs";
import { createBrowserAgent } from "../../../src/engine/client.js";
import { serviceOrigin } from "../../../src/engine/model/providers.js";

test("each service is asked for by its own host, without a port", () => {
  assert.equal(serviceOrigin({ provider: "openai" }), "https://api.openai.com/*");
  assert.equal(serviceOrigin({ provider: "claude" }), "https://api.anthropic.com/*");
  assert.equal(serviceOrigin({ provider: "gemini" }), "https://generativelanguage.googleapis.com/*");
  assert.equal(serviceOrigin({ provider: "ollama" }), "http://localhost/*");
  assert.equal(
    serviceOrigin({ provider: "compatible", baseUrl: "https://api.example.com:8443/v1" }),
    "https://api.example.com/*",
  );
});

test("nothing is asked for before a service and its address are chosen", async () => {
  const requests = [];
  const agent = createBrowserAgent({ permissions: { request: async (wanted) => requests.push(wanted) } });
  await agent.askAccess({ provider: "" });
  await agent.askAccess({ provider: "compatible", baseUrl: "not an address" });
  await agent.askAccess({ provider: "openai" });
  assert.deepEqual(requests, [{ origins: ["https://api.openai.com/*"] }]);
});

test("the browser build installs without asking for the server's address", () => {
  const dir = mkdtempSync(join(tmpdir(), "parakh-build-"));
  cpSync("src", dir, { recursive: true });
  const manifest = () => JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  useEngine(dir, "server");
  assert.deepEqual(manifest().host_permissions, ["http://127.0.0.1/*"]);
  useEngine(dir, "browser");
  assert.equal(manifest().host_permissions, undefined);
  assert.ok(manifest().permissions.includes("declarativeNetRequestWithHostAccess")); // ADR 0030
  assert.equal(manifest().short_name, "Parakh");
  rmSync(dir, { recursive: true, force: true });
});
