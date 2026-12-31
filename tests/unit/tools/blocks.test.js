import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assignEntries,
  findBlocks,
  learnedEntries,
  missingBlocks,
  planBlocks,
  swapBlocks,
} from "../../../src/tools/blocks.js";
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
  const { plan, open, blockOf } = planBlocks(fields, { education: [USF] });
  assert.deepEqual(plan, [
    { id: "s1", value: USF.school, by: "code" },
    { id: "d1", value: "MS", by: "code" },
  ]);
  assert.deepEqual(open, ["g1", "s2", "d2", "g2"]);
  assert.equal(blockOf.get("g1").title, USF.school);
  assert.equal(blockOf.get("d2").title, "College 2");
});

test("a dropdown takes a saved value only as one of its own options", () => {
  const fields = [block(1)[0], field("d", "Degree", { type: "select", options: ["Master of Science"] })];
  assert.deepEqual(planBlocks(fields, { education: [USF] }).open, ["d"]);
});

test("what was saved in a block is learned under the college typed or shown", () => {
  const fields = [...block(1, "MIT"), ...block(2)];
  const answers = [
    { id: "d1", value: "BTech" },
    { id: "s2", value: "City Institute" },
    { id: "g2", value: "8" },
  ];
  assert.deepEqual(learnedEntries(fields, answers).education, [
    { school: "MIT", degree: "BTech" },
    { school: "City Institute", gpa: "8" },
  ]);
  assert.deepEqual(learnedEntries(block(3), [{ id: "d3", value: "BA" }]).education, []);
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

test("choices are offered only for a block Parakh names, and never a college already written", () => {
  const names = (fields, entries) => planBlocks(fields, { education: entries }).blocks.map(({ choices }) => choices);
  assert.deepEqual(names([...block(1), ...block(2)], [MIT, USF]), [
    ["MIT", USF.school],
    ["MIT", USF.school],
  ]);
  assert.deepEqual(names([...block(1, "MIT"), ...block(2)], [MIT, USF]), [undefined, undefined]);
  assert.deepEqual(names(block(1), [USF]), [undefined]);
});

test("a swap replaces only what Parakh typed, and empties what the new college lacks", () => {
  const fields = [...block(1, "MIT")];
  const entries = [{ ...MIT, gpa: "8" }, USF];
  const swapped = swapBlocks(fields, { education: entries }, [{ id: "s1", from: "MIT", to: USF.school }]);
  assert.deepEqual(swapped.plan, [
    { id: "s1", value: USF.school, was: "MIT" },
    { id: "d1", value: "MS", was: "BTech" },
    { id: "g1", value: "", was: "8" },
  ]);
  assert.deepEqual(swapped.open, ["g1"]);
  assert.equal(swapped.blockOf.get("d1").title, USF.school);
  assert.deepEqual(swapBlocks(fields, { education: entries }, [{ id: "s1", from: "MIT", to: "Nowhere" }]).plan, []);
});

// Some sites ask the job title before the company.
const job = (n, held = "") => [
  field(`t${n}`, "Job Title*"),
  field(`c${n}`, "Company*", { held, filled: held !== "" }),
  field(`l${n}`, "Location"),
  field(`w${n}`, "I currently work here", { type: "checkbox" }),
  field(`f${n}`, "From*"),
  field(`u${n}`, "To*"),
  field(`r${n}`, "Role Description", { type: "textarea" }),
];
const NOW = { company: "Acme", title: "Lead", from: "03/2021", to: "Present", description: "Leads." };
const BEFORE = { company: "Acme", title: "Engineer", from: "2018", to: "2021" };

test("a job block takes the title before its company, and its own tick box", () => {
  const found = findBlocks([...job(1), ...job(2)]);
  assert.deepEqual(
    found.map(({ kind, slots }) => [kind, slots.map(([name]) => name)]),
    [
      ["experience", ["title", "location", "from", "to", "description"]],
      ["experience", ["title", "location", "from", "to", "description"]],
    ],
  );
  assert.deepEqual(
    found.map(({ ticks }) => ticks.map(({ id }) => id)),
    [["w1"], ["w2"]],
  );
});

test("jobs fill the latest first, never typing Present, and two at one company are told apart", () => {
  const fields = [...job(1), ...job(2)];
  const { plan, open, blockOf, blocks } = planBlocks(fields, { experience: [BEFORE, NOW] });
  const typed = Object.fromEntries(plan.map(({ id, value }) => [id, value]));
  assert.equal(typed.t1, "Lead");
  assert.equal(typed.t2, "Engineer");
  assert.equal(typed.u2, "2021");
  // The job still held asks for no end date: the box beside it says so.
  assert.ok(!open.includes("u1"));
  assert.equal(blockOf.get("w1").title, "Acme, Lead");
  assert.deepEqual(blocks[0].choices, ["Acme, Engineer", "Acme, Lead"]);
});

test("a lone company and title is an ordinary question until a job is saved", () => {
  const fields = [field("c", "Company"), field("t", "Job title")];
  assert.equal(planBlocks(fields, {}).blockOf.size, 0);
  assert.equal(planBlocks(fields, { experience: [NOW] }).plan.length, 2);
  assert.deepEqual(
    learnedEntries(fields, [
      { id: "c", value: "Acme" },
      { id: "t", value: "Lead" },
    ]).experience,
    [{ company: "Acme", title: "Lead" }],
  );
});

test("learning a second job at one company keeps both", async () => {
  const storage = memoryStorage();
  await learnEntries(storage, [{ company: "Acme", title: "Lead" }], "experience");
  await learnEntries(storage, [{ company: "Acme", title: "Engineer" }], "experience");
  await learnEntries(storage, [{ company: "Acme", title: "Lead", location: "Pune" }], "experience");
  const { experience } = await readDetails(storage);
  assert.deepEqual(experience, [
    { company: "Acme", title: "Lead", location: "Pune" },
    { company: "Acme", title: "Engineer" },
  ]);
});

test("knows which boxes say whose block it is", () => {
  const fields = [field("c", "Company*", { held: "" }), field("t", "Job Title"), field("l", "Location")];
  assert.deepEqual([...planBlocks(fields, { experience: [{ company: "Acme" }] }).naming], ["c", "t"]);
});

const splitDates = [
  field("c", "Company*", { held: "" }),
  field("fm", "From month"),
  field("fy", "From year"),
  field("tm", "To month", { type: "select", options: ["January", "June"] }),
  field("ty", "To year"),
];

test("a date split into month and year takes each part of the saved date", () => {
  const dated = (from, to) => planBlocks(splitDates, { experience: [{ company: "Acme", from, to }] });
  const values = (planned) => planned.plan.slice(1).map(({ value }) => value);
  assert.deepEqual(values(dated("March 2021", "06/2024")), ["03", "2021", "June", "2024"]);
  assert.deepEqual(values(dated("2021-03", "Jan, 2024")), ["03", "2021", "January", "2024"]);
  // A year alone leaves the month to the person, and "Present" is no date.
  assert.deepEqual(values(dated("2021", "Present")), ["2021"]);
  assert.deepEqual(dated("2021", "Present").open, ["fm", "tm", "ty"]);
});

test("a date typed into two boxes is remembered as one", () => {
  const given = (answers) =>
    learnedEntries(
      splitDates,
      Object.entries({ c: "Acme", ...answers }).map(([id, value]) => ({ id, value })),
    ).experience;
  assert.deepEqual(given({ fm: "03", fy: "2021", ty: "2024" }), [{ company: "Acme", from: "03/2021", to: "2024" }]);
  assert.deepEqual(given({ fm: "03" }), []);
});

test("counts the blocks still needed, and none while a name on the form is not recognised", () => {
  const saved = { education: [USF, MIT], experience: [{ company: "Acme" }] };
  assert.deepEqual(missingBlocks(block(1), saved), [
    { kind: "education", count: 1 },
    { kind: "experience", count: 1 },
  ]);
  assert.deepEqual(missingBlocks(block(1, "USF Tampa"), { education: [USF, MIT] }), []);
  assert.deepEqual(missingBlocks([], {}), []);
});

test("a block keeps its entry when the page is read again, though two jobs share a company", () => {
  const acme = (n, held) => [
    { id: `c${n}`, label: "Company", type: "text", held, filled: Boolean(held) },
    { id: `t${n}`, label: "Job Title", type: "text", filled: false },
  ];
  const saved = {
    experience: [
      { company: "Acme", title: "Engineer", from: "2015", to: "2018" },
      { company: "Acme", title: "Lead", from: "2019", to: "Present" },
    ],
  };
  const first = planBlocks(acme(1, ""), saved);
  assert.deepEqual(
    first.plan.map(({ value }) => value),
    ["Acme", "Lead"],
  );
  const again = planBlocks([...acme(1, "Acme"), ...acme(2, "")], saved, first.kept);
  assert.deepEqual(
    again.plan.map(({ value }) => value),
    ["Lead", "Acme", "Engineer"],
  );
  assert.equal(again.keys.get("c1"), first.keys.get("c1"));
});

test("a job still held does not ask for its end date when a box says so", () => {
  const boxes = [
    { id: "c", label: "Company", type: "text", filled: false },
    { id: "w", label: "I currently work here", type: "checkbox", filled: false },
    { id: "m", label: "To month", type: "text", filled: false },
    { id: "y", label: "To year", type: "text", filled: false },
  ];
  const held = { experience: [{ company: "Acme", from: "2021", to: "Present" }] };
  assert.deepEqual(planBlocks(boxes, held).open, []);
  // With no box to say it, the person is still asked.
  assert.deepEqual(
    planBlocks(
      boxes.filter(({ id }) => id !== "w"),
      held,
    ).open,
    ["m", "y"],
  );
});
