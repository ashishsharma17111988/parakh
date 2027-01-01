// The answers the person typed for form questions Parakh could not fill, so the
// next form is filled without asking again. Pressing Save is their consent.
// One question asked two ways is kept once, with the newest answer.

import { sameMeaning, sameWording } from "./same-question.js";

export const SAVED_ANSWERS_KEY = "savedAnswers";
export const MAX_SAVED = 200;
export const MAX_SAVED_ANSWER = 2000;
const MAX_ALSO = 10;

// Secrets and identity numbers are never kept, whoever typed them.
// A postal PIN code, "PAN India" and the banking industry are not among them.
const NEVER =
  /password|passcode|one.?time|\botp\b|verification code|\bpin\b(?![\s-]*code)|\b(?:atm|card|login|security)\b.*\bpin\b|\bcvv\b|card number|\bbank\b|\bbanking (?:details|information)|account number|\bifsc\b|aadhaar|\bpan\b(?![\s-]*india\b)|passport|social security|\bssn\b|national id/i;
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
// Every wording an entry answers, its title first.
const wordings = ({ question, also = [] }) => [question, ...also];
// Entries the person split are matched on their own words only.
const sameEntry = (a, b) => {
  const same = a.apart || b.apart ? sameWording : sameMeaning;
  return a.page === b.page && wordings(a).some((one) => wordings(b).some((other) => same(one, other)));
};

// The other wordings, without repeats or the title itself.
function otherWordings(question, names) {
  const others = names.filter((name) => !sameWording(name, question));
  return others.filter((name, at) => others.findIndex((one) => sameWording(one, name)) === at).slice(-MAX_ALSO);
}

// Puts an entry in the list, joined with what already asks the same. The title
// stays the first one saved, and the new answer wins.
function join(list, entry) {
  const twins = list.filter((old) => sameEntry(old, entry));
  const first = twins[0]?.question;
  const question = first && !sameWording(first, entry.question) ? first : entry.question;
  const also = otherWordings(question, [...twins, entry].flatMap(wordings));
  const apart = twins.some((old) => old.apart) || entry.apart;
  const joined = {
    question,
    value: entry.value,
    page: entry.page,
    ...(also.length && { also }),
    ...(apart && { apart }),
  };
  return [...list.filter((old) => !twins.includes(old)), joined];
}

// Keeps what has a question and a value and may be kept.
// Returns [{ question, value, page, also?, apart? }].
export const normalizeSaved = (list) =>
  (Array.isArray(list) ? list : [])
    .map(({ question, value, page, also, apart }) => ({
      question: cleanQuestion(question),
      value: String(value ?? "")
        .trim()
        .slice(0, MAX_SAVED_ANSWER),
      page: page ?? "",
      ...(also?.length && { also: also.map(cleanQuestion).filter(Boolean) }),
      ...(apart && { apart: true }),
    }))
    .filter(({ question, value }) => question && value && !neverSave(question));

export const readSaved = async (storage) => normalizeSaved(await storage.get(SAVED_ANSWERS_KEY));
export const writeSaved = (storage, list) => storage.set(SAVED_ANSWERS_KEY, normalizeSaved(list).slice(-MAX_SAVED));

// Joins what was saved twice before this was done.
export async function tidySaved(storage) {
  const saved = await readSaved(storage);
  const joined = saved.reduce(join, []);
  if (joined.length < saved.length) await writeSaved(storage, joined);
}

// entries: [{ label, type, value }] typed on the form at url. Returns how many
// were saved and, when one joined a question worded otherwise, that title.
export async function rememberAnswers(storage, entries, url) {
  const added = normalizeSaved(
    entries.map(({ label, type, value }) => ({
      question: label,
      value,
      page: type === "textarea" && ABOUT_THEM.test(label) ? pageOf(url) : "",
    })),
  );
  let list = await readSaved(storage);
  let same;
  for (const entry of added) {
    list = join(list, entry);
    const { question } = list.at(-1);
    if (!sameWording(question, entry.question)) same ??= question;
  }
  await writeSaved(storage, list);
  return { count: added.length, ...(same && { same }) };
}

// { question: value } for the form at url. One saved for that page wins.
export function answersFor(list, url) {
  const page = pageOf(url);
  const usable = list.filter((entry) => !entry.page || entry.page === page);
  usable.sort((a, b) => Number(Boolean(a.page)) - Number(Boolean(b.page)));
  return Object.fromEntries(usable.map(({ question, value }) => [question, value]));
}
