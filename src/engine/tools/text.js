// Everything is compared in the form textNorm gives. These rules are the same as
// server/parakh/tools/text.py, which contract/tool-cases.json holds them to.

import { textNorm } from "../../tools/text-norm.js";

export { textNorm };

// Whole words only. Both must be textNorm output.
export const containsTerm = (normText, term) => Boolean(term) && ` ${normText} `.includes(` ${term} `);

// Every run of digits, in any script, as Python reads them.
export const numbers = (text) => new Set(String(text).match(/\p{Nd}+/gu) ?? []);

// Counted and cut by character, as Python does, so an emoji is never halved.
export const longerThan = (text, limit) => text.length > limit && [...text].length > limit;
export const clip = (text, limit) => (longerThan(text, limit) ? [...text].slice(0, limit).join("") : text);

// A quote the model gives as evidence must really be in the page text.
export function verifyEvidence(pageText, quote) {
  const wanted = textNorm(quote);
  if (wanted.length < 8) return "The quote is too short to check. Quote a full phrase from the job text.";
  if (!containsTerm(textNorm(pageText), wanted)) return "The quote was not found in the job text.";
  return null;
}
