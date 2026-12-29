// Points a copy of the extension at one of the two engines.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ENGINES = ["server", "browser"];

export function useEngine(dir, engine) {
  if (!ENGINES.includes(engine)) throw new Error(`Unknown engine "${engine}". Use ${ENGINES.join(" or ")}.`);
  const file = join(dir, "ports", "agent.js");
  const source = readFileSync(file, "utf8");
  const chosen = source.replace(/^export const ENGINE = "\w+";$/m, `export const ENGINE = "${engine}";`);
  if (!chosen.includes(`export const ENGINE = "${engine}";`)) throw new Error(`No ENGINE line in ${file}`);
  writeFileSync(file, chosen);
}
