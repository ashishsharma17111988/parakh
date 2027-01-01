// Starts a browser with the extension loaded in a throwaway profile.
import { chromium } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { useEngine } from "../../scripts/engine.mjs";

// A test cannot click the toolbar icon or Chrome's permission prompt. Tests
// that need those pass hostPermissions, which go into a copy of the manifest.
// The shipped manifest is not touched, and a static test pins its permissions.
// Granting "http://*/*" and "https://*/*" this way is the following switch on.
export async function launchExtension({ hostPermissions, engine = "server", args = [] } = {}) {
  const workDir = mkdtempSync(join(tmpdir(), "parakh-"));
  let extensionPath = resolve("src");
  if (hostPermissions || engine !== "server") {
    extensionPath = join(workDir, "extension");
    cpSync(resolve("src"), extensionPath, { recursive: true });
    useEngine(extensionPath, engine);
    const file = join(extensionPath, "manifest.json");
    writeFileSync(
      file,
      JSON.stringify({
        ...JSON.parse(readFileSync(file, "utf8")),
        ...(hostPermissions && { host_permissions: hostPermissions }),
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
