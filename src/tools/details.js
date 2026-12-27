// The person's details and standard answers for application forms. The model
// drafts them, the person checks them, and only what they approve is saved.

export const DETAILS_KEY = "details";
// Drafted and not yet approved. Nothing fills a form from it.
export const DRAFT_KEY = "detailsDraft";

export const FIELDS = Object.freeze({
  fullName: "Full name",
  email: "Email",
  phone: "Phone",
  city: "City",
  currentEmployer: "Current employer",
});

export const QUESTIONS = Object.freeze([
  "Tell us about yourself",
  "Why should we hire you?",
  "Describe your most recent role",
]);

// The parts of a history a form asks about block by block. Each entry is told
// apart by its key, and the list is kept with the most recent first.
export const SECTIONS = Object.freeze({
  education: {
    title: "Education",
    one: "college",
    key: "school",
    fields: {
      school: "School or university",
      degree: "Degree",
      field: "Field of study",
      from: "From",
      to: "To",
      gpa: "GPA",
    },
  },
  experience: {
    title: "Work experience",
    one: "job",
    key: "company",
    also: "title",
    long: ["description"],
    fields: {
      company: "Company",
      title: "Job title",
      location: "Location",
      from: "From",
      to: "To",
      description: "Description",
    },
  },
});
const MAX_ENTRIES = 10;

// Two spellings of a name that differ only in case or punctuation are one.
export const sameName = (a, b) => {
  const plain = (name) =>
    String(name ?? "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\bthe\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  return plain(a) !== "" && plain(a) === plain(b);
};

// Two entries are one when the name matches and, for jobs, the titles do not differ.
export const sameEntry = ({ key, also }, a, b) =>
  sameName(a[key], b[key]) && (!a[also] || !b[also] || sameName(a[also], b[also]));

const clean = (values, keys) =>
  Object.fromEntries(keys.map((key) => [key, String(values?.[key] ?? "").trim()]).filter(([, value]) => value));

const cleanEntries = (list, { key, fields }) =>
  (Array.isArray(list) ? list : [])
    .map((entry) => clean(entry, Object.keys(fields)))
    .filter((entry) => entry[key])
    .slice(0, MAX_ENTRIES);

export const normalizeDetails = (raw) => ({
  details: clean(raw?.details, Object.keys(FIELDS)),
  answers: clean(raw?.answers, QUESTIONS),
  ...Object.fromEntries(Object.entries(SECTIONS).map(([name, section]) => [name, cleanEntries(raw?.[name], section)])),
});

export const readDetails = async (storage) => {
  const saved = await storage.get(DETAILS_KEY);
  return saved ? normalizeDetails(saved) : null;
};

export const readDraft = async (storage) => {
  const draft = await storage.get(DRAFT_KEY);
  return draft ? normalizeDetails(draft) : null;
};

export const saveDraft = (storage, values) => storage.set(DRAFT_KEY, normalizeDetails(values));

// A college learned from a form is not the person approving their details.
export const isApproved = (saved) =>
  Boolean(saved && Object.keys(saved.details).length + Object.keys(saved.answers).length > 0);

// Adds to the saved entries what the person typed into a form.
export async function learnEntries(storage, entries, name = "education") {
  if (entries.length === 0) return;
  const section = SECTIONS[name];
  const { key } = section;
  const saved = normalizeDetails(await storage.get(DETAILS_KEY));
  for (const entry of entries) {
    const at = saved[name].findIndex((own) => sameEntry(section, own, entry));
    if (at === -1) saved[name].push(entry);
    else saved[name][at] = { ...saved[name][at], ...entry, [key]: saved[name][at][key] };
  }
  await storage.set(DETAILS_KEY, normalizeDetails(saved));
}

export async function saveDetails(storage, values) {
  await storage.set(DETAILS_KEY, normalizeDetails(values));
  await storage.remove(DRAFT_KEY);
}

// A draft fills the empty details and never replaces one the person has. The
// standard answers are refined, so the draft replaces them, unless the person
// typed in a box while the model was working (`sent` is what it was given).
export function mergeDraft(current, draft, sent = current) {
  const [mine, drafted, before] = [current, draft, sent].map(normalizeDetails);
  const refined = Object.entries(drafted.answers).filter(
    ([question]) => mine.answers[question] === before.answers[question],
  );
  const entries = Object.entries(SECTIONS).map(([name, section]) => {
    const match = (entry) => (other) => sameEntry(section, entry, other);
    const kept = mine[name].map((own) => ({ ...drafted[name].find(match(own)), ...own }));
    return [name, [...kept, ...drafted[name].filter((one) => !mine[name].some(match(one)))]];
  });
  return {
    details: { ...drafted.details, ...mine.details },
    answers: { ...mine.answers, ...Object.fromEntries(refined) },
    ...Object.fromEntries(entries),
  };
}

// Where a detail was found, so the person knows what to check it against.
export function sourceOf(value, profile) {
  const has = (text) => (text ?? "").toLowerCase().includes(value.toLowerCase());
  if (!value) return "";
  if (has(profile?.resumeText)) return "From resume";
  return has(profile?.linkedinText) ? "From LinkedIn" : "";
}
