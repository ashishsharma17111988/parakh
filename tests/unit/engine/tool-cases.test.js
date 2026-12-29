// The browser engine's tools answer as the server's do (ADR 0028). The cases
// are written by server/tests/test_tool_cases.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTools, newRunState } from "../../../src/engine/tools/index.js";
import { FILLER, WEIGHTS } from "../../../src/engine/tools/match-skills.js";
import { PLACE_GROUPS } from "../../../src/engine/tools/places.js";
import { engineProfile } from "../../../src/engine/tools/profile.js";
import { FOLLOWS_FROM } from "../../../src/engine/tools/related.js";
import { ALIAS_GROUPS } from "../../../src/tools/quick-check.js";

const cases = JSON.parse(readFileSync(new URL("../../../contract/tool-cases.json", import.meta.url), "utf8"));
const now = () => new Date(cases.now);
const toolsFor = ({ page, profile }, state) => createTools({ page, profile: engineProfile(profile), now, state });

test("the model is told the same about every tool", () => {
  const scenario = cases.scenarios["a whole review"];
  const told = toolsFor(scenario, newRunState()).map(({ name, description, parameters }) => ({
    name,
    description,
    parameters,
  }));
  assert.deepEqual(told, cases.tools);
});

test("the tables are the server's", () => {
  const { weights, filler, places, followsFrom, skills } = cases.tables;
  assert.deepEqual(WEIGHTS, weights);
  assert.deepEqual([...FILLER].sort(), filler);
  assert.deepEqual(PLACE_GROUPS, places);
  assert.deepEqual(FOLLOWS_FROM, followsFrom);
  assert.deepEqual(ALIAS_GROUPS, skills);
});

for (const [name, scenario] of Object.entries(cases.scenarios)) {
  test(`answers as the server does: ${name}`, () => {
    const state = newRunState();
    const tools = new Map(toolsFor(scenario, state).map((tool) => [tool.name, tool]));
    scenario.calls.forEach(([tool, args], at) => {
      assert.deepEqual(tools.get(tool).run(args), scenario.results[at], `call ${at + 1}, ${tool}`);
    });
    assert.deepEqual(state.match, scenario.match);
  });
}
