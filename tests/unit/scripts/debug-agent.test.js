import { test } from "node:test";
import assert from "node:assert/strict";
import { debugAgent } from "../../../scripts/debug-agent.mjs";
import { REVIEW_SCORE, reviewScript } from "../../helpers/review-script.js";

async function run(argv, options = {}) {
  const lines = [];
  const result = await debugAgent(argv, { env: {}, print: (line) => lines.push(line), ...options });
  return { result, out: lines.join("\n") };
}

test("prints every model call with the growing history, each tool and the score", async () => {
  const paused = [];
  const { result, out } = await run(["--fake", "--step"], { pause: async (number) => paused.push(number) });
  assert.equal(result.status, "done");
  assert.deepEqual(paused, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...out.matchAll(/sending (\d+) messages/g)].map((found) => Number(found[1])), [2, 4, 6, 8, 10, 12]);
  assert.match(out, /Tool match_skills returned/);
  assert.match(out, new RegExp(`popup shows\\): ${REVIEW_SCORE}`));
});

test("uses the real client with the key from the environment and never prints it", async () => {
  const key = "sk-proj-debug0123456789abcdefghij";
  const replies = reviewScript();
  const fetchFn = async (url, request) => {
    assert.equal(request.headers.Authorization, `Bearer ${key}`);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: replies.shift() }] }) };
  };
  const { result, out } = await run([], { env: { OPENAI_API_KEY: key }, fetchFn });
  assert.equal(result.status, "done");
  assert.ok(!out.includes(key));
});

test("without a key it says what to do", async () => {
  await assert.rejects(run([]), /Set OPENAI_API_KEY, or add --fake/);
});
