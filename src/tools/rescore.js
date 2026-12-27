// Works the score out again after the person adds or removes a skill, the same
// way match_skills does on the server, so no model call is needed. Only the
// skill they pressed moves: the server also matches other spellings of a saved
// skill, which this does not try to repeat.

export const UNSTATED = "unstated"; // a skill the model left out
const WEIGHTS = { required: 2, preferred: 1, [UNSTATED]: 1 }; // as in server/parakh/tools/match_skills.py
const FROM_SKILLS = "profile skills"; // matched only because it is in the skills list

const points = (items) => items.reduce((sum, item) => sum + (WEIGHTS[item.importance] ?? WEIGHTS.required), 0);

export function rescore(match, skill, have) {
  const name = skill.toLowerCase();
  const moves = (item) => item.skill.toLowerCase() === name && (have || item.via === FROM_SKILLS);
  const [from, to] = have ? [match.missing, match.matched] : [match.matched, match.missing];
  const moved = from.filter(moves);
  if (moved.length === 0) return match;

  const changed = moved.map((item) =>
    have
      ? { ...item, status: "matched", via: FROM_SKILLS, added: true }
      : { ...item, status: "missing", via: undefined, added: undefined },
  );
  const left = from.filter((item) => !moved.includes(item));
  const joined = [...to, ...changed];
  const [matched, missing] = have ? [joined, left] : [left, joined];
  const score = Math.round((100 * points(matched)) / points([...matched, ...missing]));
  return { ...match, score, matched, missing };
}
