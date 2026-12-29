// Skills that clearly follow from other skills. A hint never counts in the score.

import { canonicalSkill } from "./skills.js";

const GEN_AI = ["RAG", "retrieval augmented generation", "LLM", "LangChain", "prompt engineering"];
const TESTING = [
  "test driven development",
  "TDD",
  "unit testing",
  "Selenium",
  "Playwright",
  "Cypress",
  "Jest",
  "pytest",
];

// The skill a job asks for, and what in a profile shows it.
export const FOLLOWS_FROM = {
  "generative AI": GEN_AI,
  "artificial intelligence": [...GEN_AI, "generative AI", "machine learning", "deep learning", "NLP"],
  "machine learning": [...GEN_AI, "generative AI", "deep learning", "TensorFlow", "PyTorch", "scikit-learn"],
  "information retrieval": ["RAG", "retrieval augmented generation", "Elasticsearch", "vector search"],
  "software development lifecycle": ["Agile", "Scrum", "Waterfall"],
  "automated testing": TESTING,
  "database design": ["data modeling", "data modelling"],
  "data modeling": ["database design"],
  querying: ["SQL", "PostgreSQL", "MySQL"],
};
const BY_KEY = new Map(Object.entries(FOLLOWS_FROM).map(([skill, sources]) => [canonicalSkill(skill).key, sources]));

export const sourcesOf = (skill) => BY_KEY.get(canonicalSkill(skill).key) ?? [];
