// One skill under two names is kept once, with the other names listed beside it.
// What the person asked to keep separate is never joined again.

import { ALIAS_GROUPS, squash } from "./quick-check.js";

const KEYS = new Map(ALIAS_GROUPS.flatMap((group) => group.map((name) => [squash(name), squash(group[0])])));
const lower = (name) => name.toLowerCase();

// A name with no Latin letters has nothing left after squashing, so it stands for itself.
export const skillKey = (name) => KEYS.get(squash(name)) ?? (squash(name) || lower(name));

// { skills, also, apart } in, the same shape out. `merged` counts the names folded away.
export function mergeSkills({ skills, also = {}, apart = [] }) {
  const kept = [];
  const others = {};
  let merged = 0;
  const separate = (name) => apart.includes(lower(name));
  const listed = (name) => kept.find((own) => lower(own) === lower(name));
  for (const name of skills) {
    if (listed(name)) continue;
    const twin = separate(name) ? undefined : kept.find((own) => !separate(own) && skillKey(own) === skillKey(name));
    const owner = twin ?? name;
    if (twin) merged++;
    else kept.push(name);
    const names = [...(others[owner] ?? []), ...(twin ? [name] : []), ...(also[name] ?? [])];
    const unique = [...new Map(names.map((one) => [lower(one), one])).values()];
    const rest = unique.filter((one) => lower(one) !== lower(owner) && !separate(one));
    if (rest.length) others[owner] = rest;
  }
  return { skills: kept, also: others, apart, merged };
}

// Gives each name folded into `skill` its own place again.
export function separateSkill({ skills, also = {}, apart = [] }, skill) {
  const names = also[skill] ?? [];
  const rest = Object.fromEntries(Object.entries(also).filter(([owner]) => owner !== skill));
  return {
    skills: skills.flatMap((own) => (own === skill ? [own, ...names] : [own])),
    also: rest,
    apart: [...new Set([...apart, ...[skill, ...names].map(lower)])],
  };
}

const quoted = (name) => `\u201c${name}\u201d`;

// What to say when a posting names a skill another way. `own` is the person's
// name for it, if they list it. Returns null when there is nothing to add.
export function aliasNote(askedAs, own) {
  if (!askedAs?.length) return null;
  const other = askedAs.filter((name) => !own || squash(name) !== squash(own));
  if (own && other.length) return `The job says ${other.map(quoted).join(" and ")}. You have it as ${own}.`;
  if (askedAs.length < 2) return null;
  return `The job asks for ${askedAs.map(quoted).join(" and ")}. It is one skill, so it is listed once.`;
}
