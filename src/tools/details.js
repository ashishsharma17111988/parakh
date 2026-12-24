// The person's details and standard answers for application forms. The model
// drafts them, the person checks them, and only what they approve is saved.

export const DETAILS_KEY = "details";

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

export const saveDetails = (storage, values) => storage.set(DETAILS_KEY, normalizeDetails(values));

// A new draft fills the gaps and never replaces what the person already approved.
export function mergeDraft(current, draft) {
  const [mine, drafted] = [normalizeDetails(current), normalizeDetails(draft)];
  return { details: { ...drafted.details, ...mine.details }, answers: { ...drafted.answers, ...mine.answers } };
}

// Where a detail was found, so the person knows what to check it against.
export function sourceOf(value, profile) {
  const has = (text) => (text ?? "").toLowerCase().includes(value.toLowerCase());
  if (!value) return "";
  if (has(profile?.resumeText)) return "From resume";
  return has(profile?.linkedinText) ? "From LinkedIn" : "";
}
