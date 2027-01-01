// The free first look at a job (ADR 0014): plain text matching in the browser,
// no model. It can spot skills it knows and a few stated requirements. It cannot
// tell a must have from a nice to have, so it gives no score.

import { ALSO_WORDS, createMeantAsSkill, escape } from "./skill-words.js";
import { statedYears } from "./stated-years.js";

// Names that mean the same thing, the first one shown. The browser engine uses
// these too, and a test holds them to the server's (server/parakh/tools/skills.py).
export const ALIAS_GROUPS = [
  ["javascript", "js", "ecmascript", "es6"],
  ["typescript", "ts"],
  ["node.js", "node", "nodejs"],
  ["react", "reactjs", "react.js"],
  ["vue", "vuejs", "vue.js"],
  ["next.js", "nextjs"],
  ["express", "express.js", "expressjs"],
  ["c#", "csharp", "c sharp"],
  [".net", "dotnet", "dot net", ".net core", ".net framework"],
  ["asp.net", "asp.net core", "aspnet"],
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
  ["artificial intelligence", "ai"],
  ["generative ai", "gen ai", "genai"],
  ["retrieval augmented generation", "rag"],
  ["object oriented programming", "oop"],
  ["test driven development", "tdd"],
  ["sdlc", "software development life cycle", "software development lifecycle"],
  ["natural language processing", "nlp"],
  ["large language models", "llm", "llms"],
  ["ci/cd", "cicd", "ci cd", "continuous integration"],
  ["rest api", "rest", "restful", "restful api", "rest apis", "restful apis"],
  ["scikit-learn", "sklearn", "scikit learn"],
  ["power bi", "powerbi"],
];

export const SKILL_GROUPS = [
  ...ALIAS_GROUPS,
  // Common in postings, one name each.
  ...[
    "python",
    "java",
    "kotlin",
    "swift",
    "php",
    "ruby",
    "rust",
    "scala",
    "angular",
    "django",
    "flask",
    "fastapi",
    "spring boot",
    "docker",
    "terraform",
    "jenkins",
    "git",
    "linux",
    "redis",
    "mysql",
    "kafka",
    "rabbitmq",
    "elasticsearch",
    "graphql",
    "microservices",
    "snowflake",
    "spark",
    "airflow",
    "tableau",
    "excel",
    "figma",
    "selenium",
    "playwright",
    "salesforce",
    "sap",
    "agile",
    "scrum",
  ].map((name) => [name]),
];

// Ordinary words that would match almost any posting.
const TOO_COMMON = new Set(["rest", "express"]);

export const squash = (name) =>
  String(name)
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, "");
const GROUP_BY_KEY = new Map(SKILL_GROUPS.flatMap((group) => group.map((name) => [squash(name), group])));
const groupOf = (skill) => GROUP_BY_KEY.get(squash(skill)) ?? [skill.toLowerCase()];

const wordsFor = (form) => new RegExp(`(?<![a-z0-9+#])${escape(form)}(?![a-z0-9+#])`, "gi");
// Very short forms such as "js" are skipped: they appear inside other words.
const searchable = (group) => group.filter((form) => (form.length >= 3 || /[+#]/.test(form)) && !TOO_COMMON.has(form));

const plainNames = SKILL_GROUPS.flat().filter((name) => !ALSO_WORDS.has(name) && !TOO_COMMON.has(name));
const meantAsSkill = createMeantAsSkill(plainNames);

const mentions = (text, group) =>
  searchable(group).some((form) =>
    ALSO_WORDS.has(form)
      ? [...text.matchAll(wordsFor(form))].some((match) => meantAsSkill(text, match))
      : wordsFor(form).test(text),
  );

// The names a posting uses for one skill, as it writes them, when that is worth
// saying: another name than ours, or two of them. Otherwise nothing.
export function namesUsed(text, forms, label) {
  const found = new Map();
  for (const form of searchable(forms)) {
    for (const [name] of text.matchAll(wordsFor(form))) if (!found.has(squash(name))) found.set(squash(name), name);
  }
  const names = [...found.values()];
  return names.length > 1 || (names.length === 1 && squash(names[0]) !== squash(label)) ? names : [];
}

export function showsSkill(text, skill) {
  const lower = text.toLowerCase();
  return groupOf(skill).some((form) => wordsFor(form).test(lower));
}

function requirements(posting, profileText, preferences) {
  const found = [];
  const wanted = statedYears(posting);
  if (!Number.isNaN(wanted)) {
    const own = statedYears(profileText);
    if (Number.isNaN(own)) found.push({ text: `Asks for ${wanted}+ years`, tone: "quiet" });
    else found.push({ text: `${wanted}+ years: you say ${own}`, tone: own >= wanted ? "good" : "low" });
  }
  const mode = /\b(remote|hybrid|on-?site)\b/.exec(posting)?.[1].replace("-", "");
  if (mode) {
    const mine = preferences.workModes.map((value) => value.replace("-", ""));
    const tone = mine.length === 0 ? "quiet" : mine.includes(mode) ? "good" : "fair";
    found.push({ text: `Mentions ${mode === "onsite" ? "on-site" : mode} work`, tone });
  }
  if (/notice period|immediate joiner/.test(posting)) found.push({ text: "Notice period: check", tone: "fair" });
  return found;
}

function verdict(found, missing) {
  if (found + missing === 0) return "Not enough to judge";
  if (found === 0) return "Looks like a weak match";
  return found >= missing ? "Worth a closer look" : "Some of your skills are here";
}

export function quickCheck(page, profile) {
  const profileText = `${profile.resumeText}\n${profile.linkedinText}`;
  const own = profile.skills.map(groupOf);
  const groups = [...new Set([...own, ...SKILL_GROUPS])];
  const asked = groups.filter((group) => mentions(page.text, group));
  const has = (group) => own.includes(group) || mentions(profileText, group);
  const found = asked.filter(has).map((group) => group[0]);
  const missing = asked.filter((group) => !has(group)).map((group) => group[0]);
  const askedAs = asked
    .map((group) => [group[0], namesUsed(page.text, group, group[0])])
    .filter(([, names]) => names.length);
  return {
    askedAs: Object.fromEntries(askedAs),
    title: page.title,
    verdict: verdict(found.length, missing.length),
    found,
    missing,
    requirements: requirements(page.text.toLowerCase(), profileText.toLowerCase(), profile.preferences),
  };
}
