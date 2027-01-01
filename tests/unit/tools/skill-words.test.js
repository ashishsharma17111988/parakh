import { test } from "node:test";
import assert from "node:assert/strict";
import { ALSO_WORDS, createMeantAsSkill } from "../../../src/tools/skill-words.js";

const meant = createMeantAsSkill(["python", "css", "c++"]);
const skillsIn = (text) =>
  [...ALSO_WORDS].filter((word) => [...text.matchAll(new RegExp(word, "gi"))].some((match) => meant(text, match)));

for (const text of [
  "An opportunity to excel in a swift moving team",
  "Spark ideas. React quickly.\nExcel in all you do!\n- Swift action matters",
  "OPPORTUNITY TO EXCEL",
  "react, decide and move on",
])
  test(`no skill is meant in: ${text}`, () => assert.deepEqual(skillsIn(text), []));

for (const [text, ...skills] of [
  ["Strong React needed", "react"],
  ["You know react, css", "react"],
  ["Python/react or C++ and swift", "react", "swift"],
  ["react developer wanted", "react"],
  ["Experience with react is a plus", "react"],
  ["Skills:\n- React\n- Teamwork\nexcel", "react", "excel"],
  ["Tech stack: react, swift", "react", "swift"],
  ["Skills: React", "react"],
  ["Excel, Word and email", "excel"],
  ["Reports in Excel, run on Apache spark", "spark", "excel"],
  ["A modern front end (react)", "react"],
])
  test(`${skills.join(" and ")} meant in: ${text}`, () => assert.deepEqual(skillsIn(text), skills));
