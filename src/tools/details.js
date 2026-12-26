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

const clean = (values, keys) =>
  Object.fromEntries(keys.map((key) => [key, String(values?.[key] ?? "").trim()]).filter(([, value]) => value));

export const normalizeDetails = (raw) => ({
  details: clean(raw?.details, Object.keys(FIELDS)),
  answers: clean(raw?.answers, QUESTIONS),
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
  return {
    details: { ...drafted.details, ...mine.details },
    answers: { ...mine.answers, ...Object.fromEntries(refined) },
  };
}

// Where a detail was found, so the person knows what to check it against.
export function sourceOf(value, profile) {
  const has = (text) => (text ?? "").toLowerCase().includes(value.toLowerCase());
  if (!value) return "";
  if (has(profile?.resumeText)) return "From resume";
  return has(profile?.linkedinText) ? "From LinkedIn" : "";
}
