// Indian cities go by more than one name.

import { containsTerm, textNorm } from "./text.js";

export const PLACE_GROUPS = [
  ["bengaluru", "bangalore"],
  ["gurugram", "gurgaon"],
  ["mumbai", "bombay"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["pune", "poona"],
  ["mysuru", "mysore"],
  ["mangaluru", "mangalore"],
  ["kochi", "cochin"],
  ["thiruvananthapuram", "trivandrum"],
  ["kozhikode", "calicut"],
  ["visakhapatnam", "vizag"],
  ["vadodara", "baroda"],
  ["varanasi", "benares"],
  ["prayagraj", "allahabad"],
  ["puducherry", "pondicherry"],
  ["panaji", "panjim"],
  ["delhi", "new delhi"],
];

const groupOf = (norm) => PLACE_GROUPS.find((group) => group.some((name) => containsTerm(norm, name)))?.[0];

export function samePlace(a, b) {
  const first = textNorm(a);
  const second = textNorm(b);
  if (!first || !second) return false;
  if (containsTerm(first, second) || containsTerm(second, first)) return true;
  const group = groupOf(first);
  return group !== undefined && group === groupOf(second);
}
