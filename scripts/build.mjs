// Copies src to dist using Node APIs only, so it runs the same on Windows.
// The store build also gets its zip, ready to upload.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { useEngine } from "./engine.mjs";
import { zip } from "./zip.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(src, dist, { recursive: true });
// --server builds the engine that needs the Python server (ADR 0028). It is
// never uploaded, so it gets no zip.
const engine = process.argv.includes("--server") ? "server" : "browser";
useEngine(dist, engine);

const { name, version } = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
console.log(`Built ${name} ${version} into dist/ with the ${engine} engine`);

if (engine === "browser") {
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((file) => ({ name: relative(dist, file).split(sep).join("/"), data: readFileSync(file) }));
  const target = `parakh-chrome-v${version}.zip`;
  writeFileSync(join(root, target), zip(files));
  console.log(`Packed ${files.length} files into ${target}, ready to upload to the Chrome Web Store`);
}
