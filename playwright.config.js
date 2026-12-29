import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  // The review tests run on both engines (ADR 0028).
  projects: [{ name: "server engine" }, { name: "browser engine", testMatch: /review\.spec\.js/ }],
});
