// Takes keys and personal details out of anything kept for looking at later
// (ADR 0018). Pure. Patterns catch what has a recognisable shape, and the
// person's own details catch what does not, such as their name.

const KEYS = [
  /\b(?:sk|xai)-[A-Za-z0-9_-]{8,}/g,
  /\bAIza[A-Za-z0-9_-]{20,}/g,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
];
const EMAIL = /[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi;
const ID_NUMBERS = [/\b\d{3}-\d{2}-\d{4}\b/g, /\b[A-Z]{5}\d{4}[A-Z]\b/g];
// The two commonest mobile layouts first, so two numbers side by side are both
// caught, then anything else that looks like a number to ring.
const MOBILES = [
  /(?<![\w/=.-])(?:\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w/=-])/g,
  /(?<![\w/=.-])(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w/=-])/g,
];
const PHONE = /(?<![\w/=.-])\+?\(?\d{1,4}\)?(?:[ .-]?\(?\d{2,5}\)?){1,5}(?![\w/=-])/g;
const PROFILE_LINK = /(linkedin\.com\/in\/)[^/?#\s"]+/gi;
const SECRET_PARAM = /token|key|auth|secret|passw|pwd|session|sig|code|otp|email|mail|phone|mobile|name|user/i;

// A date range or a salary must not pass for a phone number.
function phoneLike(found) {
  const digits = found.replace(/\D/g, "").length;
  if (found.startsWith("+")) return digits >= 8 && digits <= 15;
  return /\D/.test(found) && digits >= 10 && digits <= 13;
}

export function maskPatterns(text) {
  let out = KEYS.reduce((all, pattern) => all.replace(pattern, "[key hidden]"), text);
  out = out.replace(EMAIL, "[email hidden]").replace(PROFILE_LINK, "$1[hidden]");
  out = ID_NUMBERS.reduce((all, pattern) => all.replace(pattern, "[ID number hidden]"), out);
  out = MOBILES.reduce((all, pattern) => all.replace(pattern, "[phone hidden]"), out);
  return out.replace(PHONE, (found) => (phoneLike(found) ? "[phone hidden]" : found));
}

// The address of a job, without sign-in tokens or details about the person.
export function cleanLink(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return maskPatterns(String(raw ?? ""));
  }
  url.username = url.password = url.hash = "";
  for (const [name, value] of [...url.searchParams])
    if (SECRET_PARAM.test(name) || maskPatterns(name) !== name || /^[\w.-]{32,}$/.test(value))
      url.searchParams.delete(name);
  return url.toString().replace(EMAIL, "[email hidden]").replace(PROFILE_LINK, "$1[hidden]");
}

const NOT_A_NAME =
  /\b(resume|curriculum|vitae|cv|profile|engineer|developer|manager|senior|lead|analyst|consultant)\b/i;

// A resume usually opens with the person's name, saved details or not.
function nameIn(resumeText) {
  const first = String(resumeText ?? "")
    .trim()
    .split("\n")[0]
    .trim();
  const words = first.split(/\s+/);
  const looks = words.length >= 2 && words.length <= 4 && words.every((word) => /^\p{Lu}[\p{L}'.-]*$/u.test(word));
  return looks && !NOT_A_NAME.test(first) ? first : "";
}

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hideAll = (text, values, label) =>
  values.reduce(
    (all, value) => all.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(value)}(?![\\p{L}\\p{N}])`, "giu"), label),
    text,
  );
const known = (values) => [...new Set(values.map((value) => String(value ?? "").trim()).filter((v) => v.length > 2))];

// job(text) is for what came from the job page, which the trace shows: only the
// person's name and contact details go. words(text) is for what the model or an
// error wrote, where their employer and places go too.
export function createHider({ details, profile } = {}) {
  const own = details?.details ?? {};
  const names = known([own.fullName, nameIn(profile?.resumeText)]);
  const contacts = known([own.email, own.phone]);
  const parts = known(names.flatMap((name) => name.split(/\s+/)));
  const work = known([own.currentEmployer]);
  const places = known([own.city, ...(profile?.preferences?.locations ?? [])]);

  const job = (text) => maskPatterns(hideAll(hideAll(text, names, "[name hidden]"), contacts, "[contact hidden]"));
  const words = (text) => {
    const out = hideAll(job(text), parts, "[name hidden]");
    return hideAll(hideAll(out, work, "[employer hidden]"), places, "[city hidden]");
  };
  return { job, words };
}
