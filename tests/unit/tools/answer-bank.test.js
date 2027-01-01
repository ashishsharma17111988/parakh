import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answersFor,
  cleanQuestion,
  MAX_SAVED,
  neverSave,
  readSaved,
  rememberAnswers,
  SAVED_ANSWERS_KEY,
  tidySaved,
  writeSaved,
} from "../../../src/tools/answer-bank.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const URL_A = "https://jobs.example/a?src=1";
const URL_B = "https://jobs.example/b";

test("a typed answer is kept for the next form, and the newest wins", async () => {
  const storage = memoryStorage();
  await rememberAnswers(storage, [{ label: "Expected salary *", type: "text", value: "20" }], URL_A);
  await rememberAnswers(storage, [{ label: "expected salary", type: "text", value: " 24 " }], URL_B);
  assert.deepEqual(answersFor(await readSaved(storage), URL_A), { "expected salary": "24" });
});

test("a long answer about one employer stays on their page", async () => {
  const storage = memoryStorage();
  await rememberAnswers(storage, [{ label: "Why this company?", type: "textarea", value: "Acme" }], URL_A);
  await rememberAnswers(storage, [{ label: "Hobbies", type: "textarea", value: "Chess" }], URL_A);
  const saved = await readSaved(storage);
  assert.deepEqual(answersFor(saved, "https://jobs.example/a?again"), {
    "Why this company?": "Acme",
    Hobbies: "Chess",
  });
  assert.deepEqual(answersFor(saved, URL_B), { Hobbies: "Chess" });
  assert.deepEqual(answersFor(saved, "not a url"), { Hobbies: "Chess" });
});

test("secrets, identity numbers and empty answers are never kept", async () => {
  const storage = memoryStorage();
  const entries = ["Aadhaar number", "Bank account number", "OTP", "Passport no", "City"].map((label) => ({
    label,
    type: "text",
    value: label === "City" ? "  " : "1234",
  }));
  await rememberAnswers(storage, entries, URL_A);
  assert.deepEqual(await readSaved(storage), []);
  assert.equal(neverSave("Expected salary"), false);
});

test("words that only look like a secret are still kept", () => {
  const fine = ["PIN code", "Postal pincode", "Can you relocate PAN India?", "Years in the banking domain"];
  assert.deepEqual(fine.filter(neverSave), []);
  const secret = ["PIN", "ATM PIN code", "PAN", "PAN card number", "Bank name", "Banking details"];
  assert.deepEqual(
    secret.filter((label) => !neverSave(label)),
    [],
  );
});

test("the list has a limit, and bad stored data reads as empty", async () => {
  const storage = memoryStorage();
  const many = Array.from({ length: MAX_SAVED + 5 }, (_, i) => ({ question: `Question ${i}`, value: "x" }));
  await writeSaved(storage, many);
  assert.equal((await readSaved(storage)).length, MAX_SAVED);
  assert.deepEqual(await readSaved(memoryStorage({ savedAnswers: "junk" })), []);
  assert.equal(cleanQuestion("  Notice (Required) * "), "Notice");
});

test("one question asked two ways is kept once, with the newest answer", async () => {
  const storage = memoryStorage();
  await rememberAnswers(storage, [{ label: "Tell us about yourself", value: "Old" }], "https://a.test/");
  const second = await rememberAnswers(storage, [{ label: "Introduce yourself", value: "New" }], "https://b.test/");
  assert.deepEqual(second, { count: 1, same: "Tell us about yourself" });
  assert.deepEqual(await readSaved(storage), [
    { question: "Tell us about yourself", value: "New", page: "", also: ["Introduce yourself"] },
  ]);
});

test("answers saved twice before are joined, and split ones stay split", async () => {
  const twice = [
    { question: "About you", value: "One", page: "" },
    { question: "Introduce yourself", value: "Two", page: "" },
  ];
  const storage = memoryStorage({ [SAVED_ANSWERS_KEY]: twice });
  await tidySaved(storage);
  assert.equal((await readSaved(storage)).length, 1);
  const split = twice.map((entry) => ({ ...entry, apart: true }));
  await writeSaved(storage, split);
  await tidySaved(storage);
  await rememberAnswers(storage, [{ label: "About you", value: "Three" }], "https://a.test/");
  assert.deepEqual(
    (await readSaved(storage)).map(({ question, value, apart }) => [question, value, apart]),
    [
      ["Introduce yourself", "Two", true],
      ["About you", "Three", true],
    ],
  );
});
