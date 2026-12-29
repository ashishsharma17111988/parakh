// Copies src to dist using Node APIs only, so it runs the same on Windows.
// The zip for store upload is added in iteration 8.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { useEngine } from "./engine.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(src, dist, { recursive: true });
// --browser builds the engine that needs no server (ADR 0028).
const engine = process.argv.includes("--browser") ? "browser" : "server";
useEngine(dist, engine);

const { name, version } = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
console.log(`Built ${name} ${version} into dist/ with the ${engine} engine`);
