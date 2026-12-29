// Details, skills and resume lines and forms as the server does them (ADR 0028). The cases
// are written by server/tests/test_drafting_cases.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { draftDetails } from "../../../src/engine/details.js";
import { findSkills } from "../../../src/engine/find-skills.js";
import { fillForm } from "../../../src/engine/forms.js";
import { RESUME_LINE_TOOL, suggestLine } from "../../../src/engine/suggest.js";

const cases = JSON.parse(readFileSync(new URL("../../../contract/drafting-cases.json", import.meta.url), "utf8"));

// JSON written inside a message is compared as data, so that spacing does not count.
function parsed(message) {
  if (message.role === "tool") return { ...message, content: JSON.parse(message.content) };
  if (message.role !== "user") return message;
  const at = message.content.search(/[[{]/);
  if (at < 0) return message;
  return { ...message, content: [message.content.slice(0, at), JSON.parse(message.content.slice(at))] };
}
const expectedSent = (sent) => sent.map((call) => call.map((m) => (m.role === "user" ? parsed(m) : m)));

async function replay(expected, work) {
  const replies = structuredClone(expected.replies);
  const sent = [];
  let offered = [];
  const llm = {
    async chat(messages, tools) {
      sent.push(structuredClone(messages).map(parsed));
      offered = tools;
      if (!replies.length) throw new Error("Script ran out of replies");
      return replies.shift();
    },
  };
  let outcome;
  try {
    outcome = { result: await work(llm) };
  } catch (error) {
    outcome = { error: error.message };
  }
  assert.deepEqual(sent, expectedSent(expected.sent));
  assert.deepEqual(offered, expected.tools);
  assert.deepEqual(outcome, "error" in expected ? { error: expected.error } : { result: expected.result });
}

const profileOf = (expected) => expected.profile ?? cases.profile;

for (const [name, expected] of Object.entries(cases.details))
  test(`drafts details as the server does: ${name}`, () =>
    replay(expected, (llm) => draftDetails({ profile: profileOf(expected), answers: expected.answers, llm })));

for (const [name, expected] of Object.entries(cases.skills))
  test(`finds skills as the server does: ${name}`, () =>
    replay(expected, (llm) => findSkills({ profile: profileOf(expected), llm })));

for (const [name, expected] of Object.entries(cases.suggestions))
  test(`suggests a resume line as the server does: ${name}`, () =>
    replay(expected, (llm) => suggestLine({ skill: cases.skill, done: cases.done, llm })));

for (const [name, expected] of Object.entries(cases.forms))
  test(`fills a form as the server does: ${name}`, () =>
    replay(expected, (llm) =>
      fillForm({
        fields: expected.fields,
        profile: profileOf(expected),
        details: expected.details,
        answers: expected.answers,
        useAi: expected.useAi,
        makeLlm: () => llm,
        now: () => new Date(cases.now),
      }),
    ));

test("the resume line tool is the server's", () => {
  assert.deepEqual(RESUME_LINE_TOOL, cases.lineTool);
});
