// Lower case, punctuation turned into spaces, "+" and "#" kept so that "c++" and
// "c#" survive. The same rule as server/parakh/tools/text.py.
export const textNorm = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();
