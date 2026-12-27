import { test } from "node:test";
import assert from "node:assert/strict";
import { assignEntries, findBlocks, learnedEntries, planBlocks } from "../../../src/tools/blocks.js";
import { isApproved, learnEntries, readDetails } from "../../../src/tools/details.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const field = (id, label, more = {}) => ({ id, label, type: "text", options: [], filled: false, ...more });
const block = (n, held = "") => [
  field(`s${n}`, "School or University*", { held, filled: held !== "" }),
  field(`d${n}`, "Degree*"),
  field(`g${n}`, "Overall result (GPA)"),
];
const USF = { school: "University of South Florida", degree: "MS", to: "05/2015" };
const MIT = { school: "MIT", degree: "BTech", to: "2012" };
const entryNames = (fields, entries) => assignEntries(findBlocks(fields), entries).map(({ entry }) => entry?.school);

test("a block runs from the school box to the first other question", () => {
  const fields = [
    field("j", "From"),
    ...block(1),
    field("c", "I currently attend", { type: "checkbox" }),
    field("t", "To (Actual or Expected)"),
    field("x", "Skills"),
    field("y", "Degree"),
  ];
  const [found, ...rest] = findBlocks(fields);
  assert.deepEqual(rest, []);
  assert.deepEqual(
    found.slots.map(([name]) => name),
    ["degree", "gpa", "to"],
  );
  assert.deepEqual(findBlocks([field("u", "University"), field("x", "Skills")]), []);
});

test("a named block gets its own college, and empty ones the latest of the rest", () => {
  const two = [...block(1, "M.I.T"), ...block(2)];
  assert.deepEqual(entryNames(two, [USF, { ...MIT, school: "M I T" }]), ["M I T", USF.school]);
  assert.deepEqual(entryNames([...block(1), ...block(2)], [MIT, USF]), [USF.school, "MIT"]);
  assert.deepEqual(entryNames([...block(1), ...block(2)], [MIT]), ["MIT", undefined]);
});

test("no empty block is guessed while a college on the form is not recognised", () => {
  assert.deepEqual(entryNames([...block(1, "USF Tampa"), ...block(2)], [USF, MIT]), [undefined, undefined]);
});

test("plans what is saved and asks for the rest, under each college's name", () => {
  const fields = [...block(1), ...block(2)];
  const { plan, open, titles } = planBlocks(fields, [USF]);
  assert.deepEqual(plan, [
    { id: "s1", value: USF.school, by: "code" },
    { id: "d1", value: "MS", by: "code" },
  ]);
  assert.deepEqual(open, ["g1", "s2", "d2", "g2"]);
  assert.equal(titles.get("g1"), USF.school);
  assert.equal(titles.get("d2"), "College 2");
});

test("a dropdown takes a saved value only as one of its own options", () => {
  const fields = [block(1)[0], field("d", "Degree", { type: "select", options: ["Master of Science"] })];
  assert.deepEqual(planBlocks(fields, [USF]).open, ["d"]);
});

test("what was saved in a block is learned under the college typed or shown", () => {
  const fields = [...block(1, "MIT"), ...block(2)];
  const answers = [
    { id: "d1", value: "BTech" },
    { id: "s2", value: "City Institute" },
    { id: "g2", value: "8" },
  ];
  assert.deepEqual(learnedEntries(fields, answers), [
    { school: "MIT", degree: "BTech" },
    { school: "City Institute", gpa: "8" },
  ]);
  assert.deepEqual(learnedEntries(block(3), [{ id: "d3", value: "BA" }]), []);
});

test("learning a college adds to it and does not count as approving the details", async () => {
  const storage = memoryStorage();
  await learnEntries(storage, []);
  assert.equal(await readDetails(storage), null);
  await learnEntries(storage, [{ school: "MIT", degree: "BTech" }]);
  await learnEntries(storage, [{ school: "mit", gpa: "8" }]);
  const saved = await readDetails(storage);
  assert.deepEqual(saved.education, [{ school: "MIT", degree: "BTech", gpa: "8" }]);
  assert.equal(isApproved(saved), false);
});
