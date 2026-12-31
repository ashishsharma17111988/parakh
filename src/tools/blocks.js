// A form asks for each college or job as its own block of boxes under the same
// names. Code tells the blocks apart by the name box and gives each one its own
// saved entry, so one college's degree never lands under another.

import { SECTIONS, sameName } from "./details.js";

const DATES = [
  ["from", /^(from|start (date|year))\b/i],
  ["to", /^(to|end (date|year)|graduation (date|year))\b/i],
];

// name: the box that names a block, as the text the page function takes.
// lead: a box some sites put before the name box.
const KINDS = {
  education: {
    name:
      "^(name of (the )?)?(school|university|college|institution|institute)" +
      "(\\s*(or|/|&)\\s*(university|college|institution))?(\\s+name)?[\\s*:]*$",
    slots: [
      ["degree", /^(degree|degree type|qualification)[\s*:]*$/i],
      ["field", /^(field of study|major|area of study|discipline|speciali[sz]ation)\b/i],
      ["gpa", /\bgpa\b|overall result|grade point/i],
      ...DATES,
    ],
    tick: /currently (attend|study)/i,
    pick: "College picked for this block",
    none: "College",
  },
  experience: {
    name: "^(company|employer|organi[sz]ation)(\\s+name)?[\\s*:]*$",
    slots: [
      ["title", /^(job title|position( title)?|role|designation)[\s*:]*$/i],
      ["location", /^((job|work) )?location\b/i],
      ["description", /^((role|job) )?(description|responsibilities|duties)\b/i],
      ...DATES,
    ],
    tick: /currently (work|employed)/i,
    lead: "title",
    pick: "Company picked for this block",
    none: "Job",
  },
};

export const NAME_BOXES = Object.values(KINDS)
  .map(({ name }) => name)
  .join("|");

const slotOf = (kind, { label }) => kind.slots.find(([, said]) => said.test(label))?.[0];

// Blocks of one kind: [{ box, slots: [[name, field]], ticks: [field] }]. A tick
// box inside a block is left to the person, and any other question ends it.
function blocksOfKind(fields, kind) {
  const names = new RegExp(kind.name, "i");
  const isLead = (field) => Boolean(field && kind.lead && slotOf(kind, field) === kind.lead);
  const leadFirst = isLead(fields[fields.findIndex(({ label }) => names.test(label)) - 1]);
  const blocks = [];
  let open = null;
  fields.forEach((field, at) => {
    const slot = slotOf(kind, field);
    if (names.test(field.label)) {
      const before = leadFirst && isLead(fields[at - 1]) ? fields[at - 1] : null;
      if (before && open) open.slots = open.slots.filter(([, one]) => one !== before);
      open = { box: field, slots: before ? [[kind.lead, before]] : [], ticks: [] };
      blocks.push(open);
    } else if (open && slot) open.slots.push([slot, field]);
    else if (open && field.type === "checkbox" && kind.tick.test(field.label)) open.ticks.push(field);
    else if (field.type !== "checkbox") open = null;
  });
  return blocks.filter((block) => block.slots.length > 0);
}

export const findBlocks = (fields) =>
  Object.entries(KINDS).flatMap(([name, kind]) =>
    blocksOfKind(fields, kind).map((block) => ({ ...block, kind: name })),
  );

const CURRENT = /present|current|now|till date/i;
const year = ({ to = "" }) => (CURRENT.test(to) ? Infinity : Number(/\d{4}/.exec(to)?.[0] ?? 0));

// How one saved entry is told from the others: two jobs at one company need
// their titles too.
function nameOf(entry, entries, kind) {
  const { key, also } = SECTIONS[kind];
  const twice = entries.filter((one) => sameName(one[key], entry[key])).length > 1;
  return twice && also && entry[also] ? `${entry[key]}, ${entry[also]}` : entry[key];
}

// A block that names its entry gets it. Empty blocks get the others, the latest
// first, but only when every named block was recognised: a college spelled
// another way must not be entered a second time.
export function assignEntries(blocks, entries, kind = "education", kept = []) {
  const { key } = SECTIONS[kind];
  const used = new Set();
  const named = blocks.map(({ box }, at) => {
    // What was chosen for this block earlier in the same fill stands.
    if (kept[at]?.entry) {
      used.add(kept[at].entry);
      return kept[at].entry;
    }
    if (!box.held) return null;
    const same = entries.filter((entry) => sameName(entry[key], box.held));
    const entry = same.find((one) => !used.has(one)) ?? same[0];
    used.add(entry);
    return entry;
  });
  const strangers = blocks.some(({ box }, at) => box.held && !named[at]);
  const spare = strangers ? [] : entries.filter((entry) => !used.has(entry)).sort((a, b) => year(b) - year(a));
  return blocks.map((block, at) => {
    const entry = named[at] ?? (block.box.held ? null : (spare.shift() ?? null));
    const title = block.box.held || (entry ? nameOf(entry, entries, kind) : `${KINDS[kind].none} ${at + 1}`);
    return { ...block, entry, title };
  });
}

// A date may be two boxes, each taking one part of the saved "May 2015" or "05/2015".
const PART = /\b(month|year)$/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const partOfBox = (field) => PART.exec(field.label)?.[1].toLowerCase();
function datePart(value, part) {
  if (part === "year") return /\b(19|20)\d{2}\b/.exec(value)?.[0];
  const word = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i.exec(value)?.[1];
  const number = /^(\d{1,2})[/.-](?:19|20)\d{2}$|^(?:19|20)\d{2}[/.-](\d{1,2})$/.exec(value);
  const month = word ? MONTHS.indexOf(word.toLowerCase()) + 1 : Number(number?.[1] ?? number?.[2] ?? 0);
  return month >= 1 && month <= 12 ? String(month).padStart(2, "0") : undefined;
}
// A list of months may write them as words or numbers.
const monthOption = (options, month) =>
  options.find((option) => (datePart(option, "month") ?? option.trim().padStart(2, "0")) === month);

const sameOption = (value) => (option) => option.trim().toLowerCase() === value.trim().toLowerCase();
// What a box can take of a saved value: a dropdown only one of its own options.
// "Present" is no date: the site has its own tick box for that.
function fits(field, value, name) {
  if (name === "to" && CURRENT.test(value ?? "")) return undefined;
  const part = (name === "from" || name === "to") && partOfBox(field);
  if (part && value) {
    const piece = datePart(value, part);
    if (!piece || !field.options?.length) return piece;
    return part === "month" ? monthOption(field.options, piece) : field.options.find(sameOption(piece));
  }
  return field.options?.length ? field.options.find(sameOption(value ?? "")) : value;
}
// The name box belongs to its block like the rest.
const inBlock = ({ box, slots, kind }) => [[SECTIONS[kind].key, box], ...slots];

// The blocks to handle here, each kind with its saved entries. A lone "Company"
// with a title is an ordinary question until there is a job history to use.
function assigned(fields, saved, kept) {
  return Object.keys(KINDS).flatMap((kind) => {
    const entries = saved?.[kind] ?? [];
    const found = blocksIn(fields, kind);
    if (kind === "experience" && entries.length === 0 && found.length < 2) return [];
    // What Parakh wrote in a box can be swapped for any entry not already written.
    const blocks = assignEntries(found, entries, kind, kept[kind]).map((block, at) => ({
      ...block,
      at,
      ours: Boolean(kept[kind]?.[at]?.ours),
    }));
    const written = new Set(blocks.filter(({ box, ours }) => box.filled && !ours).map(({ entry }) => entry));
    const choices = entries.filter((entry) => !written.has(entry)).map((entry) => nameOf(entry, entries, kind));
    return blocks.map((block) => ({ ...block, choices }));
  });
}

// What the saved entries fill, what is left to ask, and the block each field is
// in. A block Parakh named itself also lists the entries it could have instead.
// Each box in a block also has a key that stays the same when the page is read
// again, and `kept` is what to pass back then, so no block changes its entry.
export function planBlocks(fields, saved, kept = {}) {
  const plan = [];
  const open = [];
  const blockOf = new Map();
  // The boxes that say which saved entry a block holds.
  const naming = new Set();
  const keys = new Map();
  const next = {};
  const blocks = assigned(fields, saved, kept).map((block) => {
    const { box, entry, title, choices, kind, ticks, at, ours } = block;
    const view = { id: box.id, label: box.label, title };
    for (const field of ticks) blockOf.set(field.id, view);
    for (const [name, field] of inBlock(block)) {
      blockOf.set(field.id, view);
      keys.set(field.id, `${kind} ${at} ${name} ${partOfBox(field) ?? ""}`);
      if (name === SECTIONS[kind].key || name === SECTIONS[kind].also) naming.add(field.id);
      if (field.filled) continue;
      const offered = fits(field, entry?.[name], name);
      if (offered) plan.push({ id: field.id, value: offered, by: "code" });
      // A job still held has no end: its tick box says so, and is offered instead.
      else if (!(name === "to" && ticks.length && CURRENT.test(entry?.to ?? ""))) open.push(field.id);
    }
    const chosen = ours || (!box.filled && plan.some(({ id }) => id === box.id));
    (next[kind] ??= [])[at] = { entry, ours: chosen };
    return chosen && choices.length > 1 ? { ...view, choices, pick: KINDS[kind].pick } : view;
  });
  return { plan, open, blockOf, blocks, naming, keys, kept: next };
}

// What was typed before a block was added: listed again under the box's new
// number, and each such field as it was read then, with its choices.
export function typedEarlier(fields, keys, typed) {
  const early = [];
  const list = fields.map((field) => {
    const was = field.filled && typed.get(keys.get(field.id));
    if (!was) return field;
    early.push({ id: field.id, value: was.value });
    return { ...was.field, id: field.id, filled: true };
  });
  return { fields: list, early };
}

// The person picks another entry for some blocks: [{ id, from, to }], by the
// name box's id and the entries' names. Each box Parakh typed (`was`) takes the
// new entry's value or is emptied. The page leaves alone whatever no longer
// reads as `was`.
export function swapBlocks(fields, saved, picks) {
  const plan = [];
  const open = [];
  const blockOf = new Map();
  for (const block of findBlocks(fields)) {
    const pick = picks.find(({ id }) => id === block.box.id);
    const entries = saved?.[block.kind] ?? [];
    const named = (name) => entries.find((entry) => nameOf(entry, entries, block.kind) === name);
    const next = pick && named(pick.to);
    if (!next) continue;
    const view = { id: block.box.id, title: pick.to };
    const old = named(pick.from);
    for (const [name, field] of inBlock(block)) {
      blockOf.set(field.id, view);
      const value = fits(field, next[name], name) ?? "";
      const was = fits(field, old?.[name], name) ?? "";
      if (value || was) plan.push({ id: field.id, value, was });
      if (!value && (was || !field.filled)) open.push(field.id);
    }
  }
  return { plan, open, blockOf };
}

const blocksIn = (fields, kind) => findBlocks(fields).filter((block) => block.kind === kind);
export const countBlocks = (fields, kind) => blocksIn(fields, kind).length;

// How many more blocks the form needs to hold every saved job and college.
export function missingBlocks(fields, saved) {
  return Object.keys(KINDS)
    .map((kind) => {
      const entries = saved?.[kind] ?? [];
      const found = blocksIn(fields, kind);
      // A name nobody saved may be one of ours spelled another way, so nothing is added.
      const strangers = assignEntries(found, entries, kind).some(({ box, entry }) => box.held && !entry);
      return { kind, count: strangers ? 0 : Math.max(entries.length - found.length, 0) };
    })
    .filter(({ count }) => count > 0);
}

// The two boxes of a split date are one saved value. A month alone says too little to keep.
function savedValues(slots, given) {
  const values = {};
  const parts = {};
  for (const [slot, field] of slots) {
    if (!given.has(field.id)) continue;
    const part = partOfBox(field);
    if (part) parts[slot] = { ...parts[slot], [part]: given.get(field.id) };
    else values[slot] = given.get(field.id);
  }
  for (const [slot, { month, year: inYear }] of Object.entries(parts)) {
    if (inYear) values[slot] = month ? `${month}/${inYear}` : inYear;
  }
  return values;
}

// What the person saved in the blocks, one entry per college or job, to
// remember: { education: [], experience: [] }.
export function learnedEntries(fields, answers) {
  const given = new Map(answers.map(({ id, value }) => [id, value]));
  const learned = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));
  for (const { box, slots, kind } of findBlocks(fields)) {
    const name = given.get(box.id) || box.held;
    const values = savedValues(slots, given);
    if (name && Object.keys(values).length > 0) learned[kind].push({ [SECTIONS[kind].key]: name, ...values });
  }
  return learned;
}
