// When two form questions ask one thing. The same wordings as SAME_QUESTION in
// server/parakh/forms.py, which a test holds them to: what is merged here must
// still be found when the form is filled.

import { textNorm } from "./text-norm.js";

export const SAME_QUESTION = [
  ["tell us about yourself", "tell me about yourself", "about you", "about yourself", "introduce yourself"],
  [
    "why should we hire you",
    "why should we hire you for this role",
    "why should we consider you",
    "why are you a good fit",
    "why are you a good fit for this role",
    "what makes you a good fit",
    "what makes you a good fit for this role",
  ],
  [
    "describe your most recent role",
    "describe your current role",
    "describe your current or most recent role",
    "tell us about your current role",
    "tell us about your most recent role",
  ],
  ["expected salary", "expected ctc", "salary expectation", "salary expectations", "expected annual ctc"],
  ["current salary", "current ctc", "current annual ctc"],
  [
    "do you need visa sponsorship",
    "do you require visa sponsorship",
    "will you require visa sponsorship",
    "do you need sponsorship",
    "do you require sponsorship",
  ],
  ["are you willing to relocate", "willing to relocate", "are you open to relocation"],
  ["total experience", "years of experience", "total years of experience", "total work experience"],
];

// A question in another script has nothing left after textNorm.
export const plainQuestion = (question) => textNorm(question) || question.trim().toLowerCase();

export function sameWording(a, b) {
  return plainQuestion(a) === plainQuestion(b);
}

export function sameMeaning(a, b) {
  const group = SAME_QUESTION.find((said) => said.includes(plainQuestion(a)));
  return sameWording(a, b) || Boolean(group?.includes(plainQuestion(b)));
}
