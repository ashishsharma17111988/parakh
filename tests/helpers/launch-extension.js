// Starts a browser with the extension loaded in a throwaway profile.
import { chromium } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { useEngine } from "../../scripts/engine.mjs";

function openFillBox(extensionPath) {
  const file = join(extensionPath, "ports", "fill-panel.js");
  const source = readFileSync(file, "utf8");
  const open = source.replace('attachShadow({ mode: "closed" })', 'attachShadow({ mode: "open" })');
  if (open === source) throw new Error("The Fill box is no longer closed to the page");
  writeFileSync(file, open);
}

// A test cannot click the toolbar icon or Chrome's permission prompt. Tests
// that need those pass hostPermissions, which go into a copy of the manifest.
// The shipped manifest is not touched, and a static test pins its permissions.
// The Fill box is closed to the page, and so to Playwright, so the copy opens it
// unless sealed. Granting "http://*/*" and "https://*/*" this way is the following switch on.
export async function launchExtension({ hostPermissions, engine = "server", sealed = false, args = [] } = {}) {
  const workDir = mkdtempSync(join(tmpdir(), "parakh-"));
  const extensionPath = join(workDir, "extension");
  cpSync(resolve("src"), extensionPath, { recursive: true });
  useEngine(extensionPath, engine);
  if (!sealed) openFillBox(extensionPath);
  if (hostPermissions) {
    const file = join(extensionPath, "manifest.json");
    writeFileSync(
      file,
      JSON.stringify({
        ...JSON.parse(readFileSync(file, "utf8")),
        host_permissions: hostPermissions,
      }),
    );
  }
  const context = await chromium.launchPersistentContext(join(workDir, "profile"), {
    channel: "chromium",
    executablePath: process.env.PARAKH_CHROME || undefined,
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, ...args],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent("serviceworker");
  const base = `chrome-extension://${new URL(worker.url()).host}`;
  return {
    context,
    popupUrl: `${base}/popup/popup.html`,
    settingsUrl: `${base}/settings/settings.html`,
    traceUrl: `${base}/trace/trace.html`,
    trackerUrl: `${base}/tracker/tracker.html`,
    async close() {
      await context.close();
      rmSync(workDir, { recursive: true, force: true });
    },
  };
}
