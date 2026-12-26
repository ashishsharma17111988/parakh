// Splits typed or found skills into single names. A comma inside brackets does
// not end a name, and "Agentic AI (LangGraph, n8n)" names all three.

const OUTSIDE_BRACKETS = /[,\n](?![^()\n]*\))/;
const WITH_LIST = /^(.*?)\s*\(([^()]*,[^()]*)\)$/;

const expand = (name) => {
  const listed = WITH_LIST.exec(name);
  return listed ? [listed[1], ...listed[2].split(",")] : [name];
};

export function skillNames(text) {
  const names = String(text ?? "")
    .split(OUTSIDE_BRACKETS)
    .flatMap((part) => expand(part.trim()))
    .map((name) => name.trim())
    .filter(Boolean);
  return [...new Set(names)];
}
