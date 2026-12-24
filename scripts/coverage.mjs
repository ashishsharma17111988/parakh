// Runs the unit tests with coverage. Prints the table, writes
// coverage/lcov.info for tools, and fails when the total drops too low.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

// A little under where the project is. Raise them when coverage grows, never
// lower them to get a change through.
const MINIMUM = { lines: 96, branches: 90, functions: 92 };

mkdirSync("coverage", { recursive: true });
const { status } = spawnSync(
  process.execPath,
  [
    "--test",
    "--experimental-test-coverage",
    "--test-coverage-include=src/**/*.js",
    "--test-coverage-exclude=src/vendor/**",
    ...Object.entries(MINIMUM).map(([what, percent]) => `--test-coverage-${what}=${percent}`),
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=lcov",
    "--test-reporter-destination=coverage/lcov.info",
    "tests/unit/**/*.test.js",
    "tests/static/**/*.test.js",
  ],
  { stdio: "inherit" },
);
process.exit(status ?? 1);
