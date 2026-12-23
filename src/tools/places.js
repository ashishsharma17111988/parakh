// Indian cities go by more than one name. Add groups as needed.
import { containsTerm, textNorm } from "./text.js";

const GROUPS = [
  ["bengaluru", "bangalore"],
  ["gurugram", "gurgaon"],
  ["mumbai", "bombay"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["pune", "poona"],
];

function groupOf(normText) {
  const found = GROUPS.find((group) => group.some((name) => containsTerm(normText, name)));
  return found ? found[0] : null;
}

export function samePlace(a, b) {
  const first = textNorm(a);
  const second = textNorm(b);
  if (!first || !second) return false;
  if (containsTerm(first, second) || containsTerm(second, first)) return true;
  const group = groupOf(first);
  return group !== null && group === groupOf(second);
}
