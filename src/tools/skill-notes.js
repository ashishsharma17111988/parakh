// What the user has written about a skill, kept so a later job that asks for it
// can offer it again. Storage is injected and encrypts this key.

export const SKILL_NOTES_KEY = "skillNotes";
const MAX_NOTES = 200;

const asList = (value) => (Array.isArray(value) ? value : []);

// Newest first, one per skill.
export async function listSkillNotes(storage) {
  return asList(await storage.get(SKILL_NOTES_KEY));
}

export async function saveSkillNote(storage, note) {
  await storage.update(SKILL_NOTES_KEY, (current) =>
    [note, ...asList(current).filter((item) => item.skill !== note.skill)].slice(0, MAX_NOTES),
  );
}

export async function removeSkillNote(storage, skill) {
  await storage.update(SKILL_NOTES_KEY, (current) => asList(current).filter((item) => item.skill !== skill));
}
