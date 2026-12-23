// Copies src to dist using Node APIs only, so it runs the same on Windows.
// The zip for store upload is added in iteration 8.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(src, dist, { recursive: true });

const { name, version } = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
console.log(`Built ${name} ${version} into dist/`);
