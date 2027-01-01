// npm runs this after it raises the version in package.json, so the extension's
// manifest says the same. `npm run release -- minor` starts it.
import { readFileSync, writeFileSync } from "node:fs";

const MANIFEST = "src/manifest.json";
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const manifest = readFileSync(MANIFEST, "utf8");
writeFileSync(MANIFEST, manifest.replace(/^( {2}"version": ")[^"]*/m, `$1${version}`));
console.log(`Parakh is now ${version}`);
