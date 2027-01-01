// Some skills are also ordinary words: "an opportunity to excel", "react quickly".
// This tells by how one is written whether the skill is meant.

export const ALSO_WORDS = new Set(["react", "swift", "spark", "excel"]);

export const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SEPARATOR = String.raw`\s*(?:[,/&|•]|\band\b|\bor\b)\s*`;
const SAID_BEFORE =
  /(?:\b(?:using|knowledge of|(?:experience|proficien\w+|skills?|expertise) (?:in|with)|microsoft|ms|apache)\s+|\b(?:skills?|stack|technologies|tools)\s*:[^.\n]*|\()$/i;
const SAID_AFTER =
  /^\s+(?:js|native|hooks|redux|ui|sql|streaming|developers?|engineers?|programming|framework|experience|skills?|formulas|macros)\b/i;
const STARTS_ITS_LINE = /(?:^|[\n.!?•*-])\s*$/;
const ENDS_ITS_LINE = /^\s*(?:\n|$)/;
const ANOTHER_NAME_AFTER = /^\s*(?:[,/&]|and\b|or\b)\s*[A-Z]/;
const REACH = 60; // characters looked at on each side

// otherSkills: names that are never ordinary words, so one beside it settles it.
export function createMeantAsSkill(otherSkills) {
  const known = `(?<![a-z0-9+#])(?:${otherSkills.map(escape).join("|")})(?![a-z0-9+#])`;
  const knownBefore = new RegExp(`${known}${SEPARATOR}$`, "i");
  const knownAfter = new RegExp(`^${SEPARATOR}${known}`, "i");

  return (text, { 0: word, index }) => {
    const before = text.slice(Math.max(0, index - REACH), index);
    const after = text.slice(index + word.length, index + word.length + REACH);
    if (SAID_BEFORE.test(before) || SAID_AFTER.test(after) || knownBefore.test(before) || knownAfter.test(after))
      return true;
    const capital = /^[A-Z][a-z]/.test(word);
    if (!STARTS_ITS_LINE.test(before)) return capital;
    // A capital says nothing at the start of a sentence.
    return ENDS_ITS_LINE.test(after) || (capital && ANOTHER_NAME_AFTER.test(after));
  };
}
