// Skill names differ between a job post and a resume ("JS", "JavaScript",
// "Node", "Node.js"). Each group below lists names that mean the same thing.
// The first name is the one we show. Extend the table as real posts need it.
// "go" and ".net" are left out on purpose because they collide with common words.

import { textNorm } from "./text.js";

const GROUPS = [
  ["javascript", "js", "ecmascript", "es6"],
  ["typescript", "ts"],
  ["node.js", "node", "nodejs"],
  ["react", "reactjs", "react.js"],
  ["vue", "vuejs", "vue.js"],
  ["next.js", "nextjs"],
  ["express", "express.js", "expressjs"],
  ["c#", "csharp", "c sharp"],
  ["c++", "cpp"],
  ["golang", "go lang"],
  ["postgresql", "postgres", "psql"],
  ["mongodb", "mongo"],
  ["sql", "structured query language"],
  ["html", "html5"],
  ["css", "css3"],
  ["kubernetes", "k8s"],
  ["amazon web services", "aws"],
  ["google cloud platform", "gcp", "google cloud"],
  ["microsoft azure", "azure"],
  ["machine learning", "ml"],
  ["natural language processing", "nlp"],
  ["large language models", "llm", "llms"],
  ["ci/cd", "cicd", "ci cd", "continuous integration"],
  ["rest api", "rest", "restful", "restful api", "rest apis", "restful apis"],
  ["scikit-learn", "sklearn", "scikit learn"],
  ["power bi", "powerbi"],
];

const squash = (name) => String(name).toLowerCase().replace(/[^a-z0-9+#]+/g, "");

const groupByKey = new Map();
for (const group of GROUPS) {
  for (const name of group) groupByKey.set(squash(name), group);
}

// A stable key and a display label for any skill name.
export function canonicalSkill(name) {
  const group = groupByKey.get(squash(name));
  if (group) return { key: squash(group[0]), label: group[0], forms: group };
  const label = String(name).trim();
  return { key: squash(label), label, forms: [label] };
}

// Every name for a skill, in the form used to compare text.
export function skillForms(name) {
  return canonicalSkill(name).forms.map(textNorm);
}

// Names worth looking for inside a whole resume. Very short forms such as "js"
// or "ml" are skipped because they appear inside other words and abbreviations.
export function searchableForms(name) {
  return skillForms(name).filter((form) => form.length >= 3 || /[+#]/.test(form));
}
