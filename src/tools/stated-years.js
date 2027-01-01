// The years of experience a posting or a resume states, read without a model.

const YEARS = /(\d{1,2})\s*(?:\+|(?:-|to)\s*\d{1,2})?\s*(?:years|yrs)\b/g;
// "We have been around for 25 years" is the company's age, not a requirement.
const THE_COMPANY_BEFORE =
  /\b(?:we(?:['’]ve| have) been|we bring|we have (?:over|more than)|founded|established|in business)\b[^.\n]{0,40}$/;
const EXPERIENCE_AFTER = /^[^.\n]{0,40}?experience/;
const EXPERIENCE_BEFORE = /experience[^.\n]{0,25}$/;

// Years said to be of experience come first, then any others that could be.
export function statedYears(text) {
  const found = [...text.matchAll(YEARS)]
    .map(({ 0: words, 1: years, index }) => ({
      years: Number(years),
      before: text.slice(Math.max(0, index - 80), index),
      after: text.slice(index + words.length, index + words.length + 60),
    }))
    .filter(({ before, after }) => !THE_COMPANY_BEFORE.test(before) && !/^\s+ago\b/.test(after));
  const stated = found.find(({ before, after }) => EXPERIENCE_AFTER.test(after) || EXPERIENCE_BEFORE.test(before));
  return (stated ?? found[0])?.years ?? NaN;
}
