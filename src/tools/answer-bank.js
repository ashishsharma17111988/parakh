// The answers the person typed for form questions Parakh could not fill, so the
// next form is filled without asking again. Pressing Save is their consent.

export const SAVED_ANSWERS_KEY = "savedAnswers";
export const MAX_SAVED = 200;
export const MAX_SAVED_ANSWER = 2000;

// Secrets and identity numbers are never kept, whoever typed them.
const NEVER =
  /password|passcode|one.?time|\botp\b|verification code|\bpin\b|\bcvv\b|card number|bank|account number|\bifsc\b|aadhaar|\bpan\b|passport|social security|\bssn\b|national id/i;
// A long answer about this employer must not turn up on another one's form.
const ABOUT_THEM = /company|\bwhy\b|\bus\b|\brole\b|position|team|\bjoin|\bthis\b/i;

export const neverSave = (label) => NEVER.test(label);

// The same cleaning the server does before it compares two questions.
export const cleanQuestion = (label) =>
  String(label ?? "")
    .replace(/\((required|optional)\)|\*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const pageOf = (url) => {
  try {
    const { origin, pathname } = new URL(url);
    return origin + pathname;
  } catch {
    return "";
  }
};
const sameEntry = (a, b) => a.question.toLowerCase() === b.question.toLowerCase() && a.page === b.page;

// Keeps what has a question and a value and may be kept. Returns [{ question, value, page }].
export const normalizeSaved = (list) =>
  (Array.isArray(list) ? list : [])
    .map(({ question, value, page }) => ({
      question: cleanQuestion(question),
      value: String(value ?? "")
        .trim()
        .slice(0, MAX_SAVED_ANSWER),
      page: page ?? "",
    }))
    .filter(({ question, value }) => question && value && !neverSave(question));

export const readSaved = async (storage) => normalizeSaved(await storage.get(SAVED_ANSWERS_KEY));
export const writeSaved = (storage, list) => storage.set(SAVED_ANSWERS_KEY, normalizeSaved(list).slice(-MAX_SAVED));

// entries: [{ label, type, value }] typed on the form at url. The newest answer wins.
export async function rememberAnswers(storage, entries, url) {
  const added = normalizeSaved(
    entries.map(({ label, type, value }) => ({
      question: label,
      value,
      page: type === "textarea" && ABOUT_THEM.test(label) ? pageOf(url) : "",
    })),
  );
  const kept = (await readSaved(storage)).filter((old) => !added.some((entry) => sameEntry(old, entry)));
  await writeSaved(storage, [...kept, ...added]);
  return added.length;
}

// { question: value } for the form at url. One saved for that page wins.
export function answersFor(list, url) {
  const page = pageOf(url);
  const usable = list.filter((entry) => !entry.page || entry.page === page);
  usable.sort((a, b) => Number(Boolean(a.page)) - Number(Boolean(b.page)));
  return Object.fromEntries(usable.map(({ question, value }) => [question, value]));
}
