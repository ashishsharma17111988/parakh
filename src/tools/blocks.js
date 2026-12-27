// A form asks for each college as its own block of boxes under the same names.
// Code tells the blocks apart by the name box and gives each one its own saved
// entry, so one college's degree never lands under another.

import { SECTIONS, sameName } from "./details.js";

// The boxes that open a block. The page function takes this as text.
export const NAME_BOXES =
  "^(name of (the )?)?(school|university|college|institution|institute)" +
  "(\\s*(or|/|&)\\s*(university|college|institution))?(\\s+name)?[\\s*:]*$";
const NAME_BOX = new RegExp(NAME_BOXES, "i");

const SLOTS = [
  ["degree", /^(degree|degree type|qualification)[\s*:]*$/i],
  ["field", /^(field of study|major|area of study|discipline|speciali[sz]ation)\b/i],
  ["gpa", /\bgpa\b|overall result|grade point/i],
  ["from", /^(from|start (date|year))\b/i],
  ["to", /^(to|end (date|year)|graduation (date|year))\b/i],
];
const slotOf = ({ label }) => SLOTS.find(([, said]) => said.test(label))?.[0];

// [{ box, slots: [[name, field]] }]. A tick box inside a block is left to the
// person, and any other question ends the block.
export function findBlocks(fields) {
  const blocks = [];
  let open = null;
  for (const field of fields) {
    const slot = slotOf(field);
    if (NAME_BOX.test(field.label)) blocks.push((open = { box: field, slots: [] }));
    else if (open && slot) open.slots.push([slot, field]);
    else if (field.type !== "checkbox") open = null;
  }
  return blocks.filter((block) => block.slots.length > 0);
}

const year = (entry) => Number(/\d{4}/.exec(entry.to ?? "")?.[0] ?? 0);

// A block that names its college gets that entry. Empty blocks get the others,
// the latest first, but only when every named block was recognised: a college
// spelled another way must not be entered a second time.
export function assignEntries(blocks, entries) {
  const { key } = SECTIONS.education;
  const named = blocks.map(({ box }) => (box.held ? entries.find((entry) => sameName(entry[key], box.held)) : null));
  const strangers = blocks.some(({ box }, at) => box.held && !named[at]);
  const spare = strangers ? [] : entries.filter((entry) => !named.includes(entry)).sort((a, b) => year(b) - year(a));
  return blocks.map((block, at) => {
    const entry = named[at] ?? (block.box.held ? null : (spare.shift() ?? null));
    return { ...block, entry, title: block.box.held || entry?.[key] || `College ${at + 1}` };
  });
}

const sameOption = (value) => (option) => option.trim().toLowerCase() === value.trim().toLowerCase();
// What a box can take of a saved value: a dropdown only one of its own options.
const fits = (field, value) => (field.options?.length ? field.options.find(sameOption(value ?? "")) : value);
// The name box belongs to its block like the rest.
const inBlock = ({ box, slots }) => [[SECTIONS.education.key, box], ...slots];

// The colleges a block Parakh chose for may take: any not already on the form.
function choicesFor(blocks, entries) {
  const { key } = SECTIONS.education;
  const written = blocks.filter(({ box }) => box.filled).map(({ entry }) => entry);
  return entries.filter((entry) => !written.includes(entry)).map((entry) => entry[key]);
}

// What the saved entries fill, what is left to ask, and the block each field is
// in. A block Parakh named itself also lists the colleges it could have instead.
export function planBlocks(fields, entries) {
  const plan = [];
  const open = [];
  const blockOf = new Map();
  const assigned = assignEntries(findBlocks(fields), entries);
  const choices = choicesFor(assigned, entries);
  const blocks = assigned.map((block) => {
    const { box, entry, title } = block;
    const view = { id: box.id, label: box.label, title };
    for (const [name, field] of inBlock(block)) {
      blockOf.set(field.id, view);
      if (field.filled) continue;
      const offered = fits(field, entry?.[name]);
      if (offered) plan.push({ id: field.id, value: offered, by: "code" });
      else open.push(field.id);
    }
    const chosen = !box.filled && plan.some(({ id }) => id === box.id);
    return chosen && choices.length > 1 ? { ...view, choices } : view;
  });
  return { plan, open, blockOf, blocks };
}

// The person picks another college for some blocks: [{ id, school }], by the
// name box's id. Each box Parakh typed (`was`) takes the new college's value or
// is emptied. The page leaves alone whatever no longer reads as `was`.
export function swapBlocks(fields, entries, picks) {
  const { key } = SECTIONS.education;
  const named = (name) => entries.find((entry) => sameName(entry[key], name));
  const plan = [];
  const open = [];
  const blockOf = new Map();
  for (const block of findBlocks(fields)) {
    const pick = picks.find(({ id }) => id === block.box.id);
    const next = pick && named(pick.school);
    if (!next) continue;
    const view = { id: block.box.id, title: next[key] };
    const old = named(block.box.held);
    for (const [name, field] of inBlock(block)) {
      blockOf.set(field.id, view);
      const value = fits(field, next[name]) ?? "";
      const was = fits(field, old?.[name]) ?? "";
      if (value || was) plan.push({ id: field.id, value, was });
      if (!value && (was || !field.filled)) open.push(field.id);
    }
  }
  return { plan, open, blockOf };
}

// What the person saved in the blocks, one entry per college, to remember.
export function learnedEntries(fields, answers) {
  const given = new Map(answers.map(({ id, value }) => [id, value]));
  return findBlocks(fields).flatMap(({ box, slots }) => {
    const school = given.get(box.id) || box.held;
    const values = slots.filter(([, field]) => given.has(field.id)).map(([name, field]) => [name, given.get(field.id)]);
    return school && values.length > 0 ? [{ [SECTIONS.education.key]: school, ...Object.fromEntries(values) }] : [];
  });
}
