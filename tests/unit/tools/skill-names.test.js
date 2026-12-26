import { test } from "node:test";
import assert from "node:assert/strict";
import { skillNames } from "../../../src/tools/skill-names.js";

test("a list in brackets becomes its own skills instead of being cut in two", () => {
  assert.deepEqual(skillNames("Agile/Scrum, Agentic AI (LangGraph, n8n), Kafka"), [
    "Agile/Scrum",
    "Agentic AI",
    "LangGraph",
    "n8n",
    "Kafka",
  ]);
});

test("a short form in brackets stays part of the name", () => {
  assert.deepEqual(skillNames("Retrieval-Augmented Generation (RAG) Pipeline\nSQL, SQL"), [
    "Retrieval-Augmented Generation (RAG) Pipeline",
    "SQL",
  ]);
});
