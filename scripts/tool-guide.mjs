// Writes the browser engine's copy of the guide to the tools from the server's
// SKILL.md, which is the one to edit. Run it after changing that file.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The text below the front matter, as server/parakh/prompts.py reads it.
export const guideFrom = (skill) => skill.replaceAll("\r\n", "\n").split("---\n").slice(2).join("---\n").trim();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const guide = guideFrom(readFileSync(join(root, "server", "parakh", "SKILL.md"), "utf8"));
  const lines = guide.split("\n").map((line) => `  ${JSON.stringify(line)},`);
  writeFileSync(
    join(root, "src", "engine", "tool-guide.js"),
    `// Written by scripts/tool-guide.mjs from server/parakh/SKILL.md. Do not edit.\n\nexport const TOOL_GUIDE = [\n${lines.join("\n")}\n].join("\\n");\n`,
  );
}
