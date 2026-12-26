// Remembers which resume and LinkedIn text something was last drafted from, so
// the model is asked once per change, however and whenever the text was saved.

export const SKILLS_SOURCE_KEY = "skillsSource";
export const DETAILS_SOURCE_KEY = "detailsSource";

// A short fingerprint (FNV-1a) to compare by, so the text is not stored twice.
const fingerprint = (text) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${text.length}:${hash.toString(16)}`;
};

export function createSkillsSource(storage, key = SKILLS_SOURCE_KEY) {
  let seen = null; // taken before the first await, so two quick loads ask once

  return {
    async isNew(text) {
      if (!text) {
        seen = null;
        await storage.remove(key);
        return false;
      }
      const mark = fingerprint(text);
      if (mark === seen) return false;
      seen = mark;
      if ((await storage.get(key)) === mark) return false;
      await storage.set(key, mark);
      return true;
    },
  };
}
