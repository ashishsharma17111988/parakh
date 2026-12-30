// What the model already said about a form question, so it is never asked twice.
// Kept in session storage, so it goes when the browser closes. A question the
// model could not answer is remembered too, as null. A change to the profile or
// saved answers starts it again.

export const FILL_CACHE_KEY = "fillAnswers";

// An open answer belongs to the page that asked, since it may name the company.
// Points the person wrote make it a new question.
const keyOf = ({ type, label, options, points }, url) =>
  JSON.stringify([
    type,
    label.trim().toLowerCase(),
    options,
    type === "textarea" ? url : "",
    ...(points ? [points] : []),
  ]);

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function openFillCache(session, { basis, url }) {
  const mark = await digest(basis);
  const saved = await session.get(FILL_CACHE_KEY);
  const items = saved?.basis === mark ? saved.items : {};

  return {
    // Splits the fields into those already answered (or given up on) and the rest.
    split(fields, isSaved = () => false) {
      const plan = [];
      const left = [];
      const rest = [];
      for (const field of fields) {
        const key = keyOf(field, url);
        if (!(key in items) || isSaved(field)) rest.push(field);
        else if (items[key]) plan.push({ id: field.id, ...items[key] });
        else left.push(field.id);
      }
      return { plan, left, rest };
    },

    // asked: the ids the model considered. plan: what the server answered.
    async keep(fields, asked, plan) {
      for (const field of fields.filter(({ id }) => asked.includes(id))) {
        const answer = plan.find((item) => item.id === field.id);
        items[keyOf(field, url)] = answer ? { value: answer.value, by: answer.by } : null;
      }
      if (asked.length > 0) await session.set(FILL_CACHE_KEY, { basis: mark, items });
    },
  };
}
