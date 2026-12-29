import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  // The review tests run on both engines, and engine.spec.js drives the rest of
  // what calls a model in the browser engine (ADR 0028).
  projects: [
    { name: "server engine", testIgnore: /engine\.spec\.js/ },
    { name: "browser engine", testMatch: /(review|engine)\.spec\.js/ },
  ],
});
