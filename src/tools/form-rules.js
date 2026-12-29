import { neverSave } from "./answer-bank.js";

export const isEmail = ({ type, label }) => type === "email" || (type === "text" && /e-?mail/i.test(label));
// An application form takes a resume, or asks at least two of who you are. A
// comment box with attachments, a search or a sign-in does neither.
const WHO_YOU_ARE = [isEmail, ({ label }) => /\bname\b/i.test(label), ({ label }) => /phone|mobile/i.test(label)];
export const looksLikeApplication = (fields) =>
  fields.length >= 3 &&
  (fields.some(({ resume }) => resume) || WHO_YOU_ARE.filter((asks) => fields.some(asks)).length >= 2);

// A form in a frame could be an advert's sign-up box. An application there asks
// for a resume, or all three of who you are: a site that has the file may drop its box.
export const framedApplication = (fields) =>
  looksLikeApplication(fields) &&
  (fields.some(({ resume }) => resume) || WHO_YOU_ARE.every((asks) => fields.some(asks)));

export const isTick = ({ type }) => type === "checkbox" || type === "checkboxes";
// What the panel puts to the person: all of the above, and a lone box, which
// only their own pick may tick.
export const offerable = (field) => answerable(field) || (field.type === "checkbox" && Boolean(field.label));
export const labelsOf = (fields, ids) => fields.filter((field) => ids.includes(field.id)).map((field) => field.label);
// Ticking a lone box is consent, a file is theirs to attach, a secret is never asked for here,
// and a button pair still listed as buttons would send the form.
export const answerable = ({ type, label }) => !["checkbox", "file", "buttons"].includes(type) && !neverSave(label);
// A long consent statement is only named there.
const brief = (label) => (label.length > 80 ? `${label.slice(0, 80)}\u2026` : label);
// What the popup says about the form: how much is in, and what Fill cannot do.
export function progressOf(fields, hasResume) {
  const theirs = (field) => !field.filled && !answerable(field) && !(field.resume && hasResume);
  return {
    filled: fields.filter((field) => field.filled).length,
    total: fields.length,
    yours: fields
      .filter(theirs)
      .map((field) => brief(field.label))
      .filter(Boolean),
  };
}
// The panel sends ids back, and the label must still match. A form that added or
// dropped a box has new numbers, so then the label alone does, if only one has it.
export function stillThere(fields, asked) {
  const named = fields.filter(({ label }) => label === asked.label);
  return named.find(({ id }) => id === asked.id) ?? (named.length === 1 ? named[0] : undefined);
}

// A form with its own box for the country code refuses a number that starts
// with one. No code begins another, so these tell where each ends even with no
// space after it: 1, 7, the two digit ones listed, and three digits otherwise.
const DIAL_CODE = /^[\s\-\u2013.(]*\+(1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})[\s\-\u2013.)]*/;
const asksForCode = ({ label }) => /(country|phone|dial(l?ing)?)\s*(phone\s*)?code/i.test(label);

// A saved number can be only what was left after its code, such as "- 98450 12345".
const LEFT_OVER = /^[\s\-\u2013.]+/;

// The plan, with phone numbers cut to the part the form's phone box takes.
export function withoutDialCode(plan, fields) {
  const apart = fields.some(asksForCode);
  const phones = new Set(
    fields.filter((field) => /phone|mobile/i.test(field.label) && !asksForCode(field)).map(({ id }) => id),
  );
  const number = (value) => (apart ? value.replace(DIAL_CODE, "") : value).replace(LEFT_OVER, "");
  return plan.map((item) => (phones.has(item.id) ? { ...item, value: number(item.value) } : item));
}
