// Text helpers shared by the tools. Everything is compared in a normalised
// form: lower case, punctuation turned into spaces, "+" and "#" kept so that
// "c++" and "c#" survive.

export function textNorm(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();
}

// True when `term` appears in `normText` as whole words. Both must be textNorm output.
export function containsTerm(normText, term) {
  if (!term) return false;
  return ` ${normText} `.includes(` ${term} `);
}

// A quote the model gives as evidence must really be in the page text.
export function verifyEvidence(pageText, quote) {
  const wanted = textNorm(quote);
  if (wanted.length < 8) {
    return { ok: false, reason: "The quote is too short to check. Quote a full phrase from the job text." };
  }
  if (!containsTerm(textNorm(pageText), wanted)) {
    return { ok: false, reason: "The quote was not found in the job text." };
  }
  return { ok: true };
}
