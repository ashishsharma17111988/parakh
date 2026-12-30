// Fills the application form in one tab when the person asks. It reads the
// questions, lets the server plan the answers, types them in and offers the rest
// on the page: the person types them, or presses Draft with AI, which alone
// costs money. What they save is used on later forms. A resume file they
// uploaded is attached too. Only a choice being made, or Add for another job or college, is
// clicked, and nothing is submitted (ADR 0005). Tabs that got the button are
// remembered, so the next page of the same website gets it too: activeTab
// lasts until the person moves to another website.

import { planHome } from "../tools/home.js";
import { fail } from "../tools/result.js";
import { activeTabId, inject, liftOverPopups } from "../ports/inject.js";
import { answersFor, cleanQuestion, readSaved, rememberAnswers } from "../tools/answer-bank.js";
import {
  NAME_BOXES,
  countBlocks,
  learnedEntries,
  missingBlocks,
  planBlocks,
  swapBlocks,
  typedEarlier,
} from "../tools/blocks.js";
import { SECTIONS, learnEntries, readDetails } from "../tools/details.js";
import { openFillCache } from "../tools/fill-cache.js";
import {
  framedApplication,
  isEmail,
  isTick,
  labelsOf,
  looksLikeApplication,
  offerable,
  withoutDialCode,
  progressOf,
  stillThere,
} from "../tools/form-rules.js";
import { modelField } from "../tools/model-choice.js";
import { asQuestion, asValue } from "../tools/panel-items.js";
import { readProfile } from "../tools/profile.js";
import { readKeptResume } from "../tools/resume-file.js";

export const FILL_TABS_KEY = "fillTabs";
const FILL_SITES_KEY = "fillSites";
const PAGE_CHANGED = "The page has changed. Press Fill this page again.";
const NO_ACCESS = "Parakh cannot reach this page. Click the Parakh icon while the form is open.";

// A site that reads an attached resume redraws its form, wiping what was typed
// meanwhile. The form has settled once it looks the same this many times over.
const SETTLE = { every: 1500, same: 3, most: 8 };
// A form drawn by script can appear after the page says it has loaded.
const LOOKS = [0, 1500];
// The most choices the server takes for one question (MAX_OPTIONS in api.py).
const MAX_SENT_OPTIONS = 2000;
// The server refuses a longer label (FormField in api.py).
const MAX_SENT_LABEL = 200;
const MAX_POINTS = 800; // what the server takes of the person's own points
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const hostOf = (url = "") => (URL.canParse(url) ? new URL(url).host : "");

const NOT_SAVED = "That entry is no longer in Your details.";
const NO_EMAIL = "Add your email under Your details in Parakh settings first.";

// A locked vault goes on to the message handler, which shows the unlock screen.
function failUnlessLocked(error) {
  if (error.code === "vault_locked") throw error;
  return fail(error.message);
}

// page holds the functions that run inside the web page.
export function createFillForm({
  chromeApi,
  page,
  storage,
  session,
  server,
  keepAlive,
  onStart = async () => {},
  wait = sleep,
}) {
  const busy = new Set();

  const run = (tabId, func, args, frameId) => inject(chromeApi, { tabId, frameId }, func, args);
  const show = async (tabId, state) => {
    await liftOverPopups(chromeApi, tabId);
    return run(tabId, page.showPanel, [state]);
  };
  const readTabs = async () => (await session.get(FILL_TABS_KEY)) ?? [];
  const siteOf = async (tabId) => hostOf((await chromeApi.tabs.get(tabId)).url);
  const readSites = async () => (await session.get(FILL_SITES_KEY)) ?? {};
  async function remember(tabId) {
    await session.set(FILL_TABS_KEY, [...new Set([...(await readTabs()), tabId])]);
    await session.set(FILL_SITES_KEY, { ...(await readSites()), [tabId]: await siteOf(tabId) });
  }

  // Asks the server only about questions the model has not already been asked.
  async function planFor(tabId, fields, profile, useAi) {
    const saved = await readDetails(storage);
    const { resumeText, linkedinText, linkedinUrl, skills, preferences } = profile;
    const about = {
      profile: { resumeText, linkedinText, linkedinUrl, skills, preferences },
      details: saved?.details ?? {},
      answers: saved?.answers ?? {},
    };
    const { url = "" } = await chromeApi.tabs.get(tabId);
    const typed = answersFor(await readSaved(storage), url);
    const questions = new Set(Object.keys(typed).map((question) => question.toLowerCase()));
    const cache = await openFillCache(session, { basis: about, url });
    const known = cache.split(fields, ({ label }) => questions.has(cleanQuestion(label).toLowerCase()));
    if (known.rest.length === 0) return { plan: known.plan, left: known.left, askable: [], note: null };

    const reply = await server.fillForm({
      fields: known.rest.map((field) => ({
        ...field,
        label: field.label?.slice(0, MAX_SENT_LABEL),
        options: field.options?.slice(0, MAX_SENT_OPTIONS),
      })),
      ...about,
      answers: { ...about.answers, ...typed },
      useAi,
      ...(await modelField(storage)),
    });
    await cache.keep(known.rest, reply.asked ?? [], reply.plan);
    return {
      // Only these three, so a reply can never claim the person agreed to a tick.
      plan: [...known.plan, ...reply.plan.map(({ id, value, by }) => ({ id, value, by }))],
      left: [...known.left, ...reply.left],
      askable: reply.askable ?? [],
      note: reply.note,
    };
  }

  // Many career pages hold the form in a frame from the hiring system.
  async function readForm(tabId) {
    const top = (await run(tabId, page.readFields, [NAME_BOXES])) ?? [];
    if (looksLikeApplication(top)) return { frameId: 0, fields: top };
    const target = { tabId, allFrames: true };
    const script = { target, func: page.readFields, args: [NAME_BOXES] };
    const frames = await chromeApi.scripting.executeScript(script).catch(() => []);
    const held = frames.find(({ frameId, result }) => frameId && result && framedApplication(result));
    return held ? { frameId: held.frameId, fields: held.result } : { frameId: 0, fields: top };
  }
  const readFields = async (tabId) => (await readForm(tabId)).fields;
  const typeIn = async (tabId, plan, frameId) =>
    (await run(tabId, page.fillFields, [plan], frameId)) ?? { filled: [], failed: [] };

  // Opens each empty dropdown the site draws itself, to learn what it offers.
  // One that offers nothing until typed in stays a box to type in.
  async function withChoices(tabId, fields, frameId, only) {
    const combos = fields.filter((field) => field.combo && !field.filled && (only?.has(field.id) ?? true));
    if (combos.length === 0) return fields;
    const read = combos.map(({ id }) => ({ id, read: true }));
    const { choices = {} } = await typeIn(tabId, read, frameId);
    return fields.map(({ combo, ...field }) =>
      combo && choices[field.id]?.length ? { ...field, type: "select", options: choices[field.id] } : field,
    );
  }

  async function settled(tabId) {
    let last = "";
    for (let look = 0, same = 0; look < SETTLE.most && same < SETTLE.same; look++) {
      await wait(SETTLE.every);
      const now = JSON.stringify((await readFields(tabId)).map(({ label, filled }) => [label, filled]));
      same = now === last ? same + 1 : 0;
      last = now;
    }
  }

  // The resume goes into the first box that asks for it, without the server, and
  // before anything else is typed. Returns the form as it is afterwards, and
  // what to list for the file if the box took it.
  async function attachResume(tabId, form) {
    const file = await readKeptResume(storage);
    const box = file && form.fields.find((field) => field.resume && !field.filled);
    if (!box) return { ...form, attached: [] };
    const { filled } = await typeIn(tabId, [{ id: box.id, value: file.name, file }], form.frameId);
    if (!filled.includes(box.id)) return { ...form, attached: [] };
    await settled(tabId);
    const attached = [{ label: box.label || "Resume", value: file.name, ai: false }];
    return { ...(await readForm(tabId)), attached };
  }

  // Country first, since a site lists the states of the country picked. Returns
  // the form as it is afterwards, with what to list added.
  async function placeHome(tabId, form) {
    const saved = await readDetails(storage);
    let next = form;
    for (const part of ["country", "state"]) {
      const item = planHome(next.fields, saved, part);
      if (!item) continue;
      const { filled } = await typeIn(tabId, [item], next.frameId);
      if (!filled.includes(item.id)) continue;
      const { label } = next.fields.find((field) => field.id === item.id);
      const attached = [...next.attached, { label, value: item.value, ai: false }];
      await settled(tabId);
      next = { ...(await readForm(tabId)), attached };
    }
    return next;
  }

  // Types what the saved jobs and colleges have for the blocks on the page, and
  // notes it by each box's lasting key, since a later read numbers boxes afresh.
  async function typeBlocks(tabId, form, saved, done) {
    const places = planBlocks(form.fields, saved, done.kept).blockOf;
    const fields = await withChoices(tabId, form.fields, form.frameId, places);
    const { plan, keys, kept } = planBlocks(fields, saved, done.kept);
    const { filled } = await typeIn(tabId, plan, form.frameId);
    for (const { id, value } of plan.filter((item) => filled.includes(item.id)))
      done.typed.set(keys.get(id), { value, field: fields.find((field) => field.id === id) });
    done.kept = kept;
    await settled(tabId);
    return filled.length;
  }

  // For jobs and colleges the form has no room for: fills what is shown, then
  // adds one set of boxes at a time and fills it, so no empty sets pile up.
  // Returns the form as it is afterwards, what was typed, and how many were added.
  async function addBlocks(tabId, form, saved) {
    const done = { typed: new Map(), kept: {} };
    const missing = [];
    for (const one of missingBlocks(form.fields, saved))
      if (await run(tabId, page.addEntry, [one.kind, true], form.frameId)) missing.push(one);
    // With nothing to add, the page is filled in one go.
    if (missing.length === 0) return { ...done, form };
    let next = form;
    const reread = async () => (next = { ...(await readForm(tabId)), attached: next.attached });
    await typeBlocks(tabId, next, saved, done);
    await reread();
    const added = [];
    for (const { kind, count } of missing) {
      let more = 0;
      while (more < count) {
        const shown = countBlocks(next.fields, kind);
        if (!(await run(tabId, page.addEntry, [kind], next.frameId))) break;
        await settled(tabId);
        // A button that brought no new boxes is not pressed again.
        if (countBlocks((await reread()).fields, kind) <= shown) break;
        more++;
        // Nor is another added after one that took nothing.
        const typed = await typeBlocks(tabId, next, saved, done);
        await reread();
        if (!typed) break;
      }
      if (more) added.push(`${more} more ${SECTIONS[kind].one}${more === 1 ? "" : "s"}`);
    }
    const note = added.length ? `Added ${added.join(" and ")} from your details.` : undefined;
    return { ...done, form: next, added: note };
  }

  // A short create-account page gets the saved email and nothing else. Nothing
  // is sent to the server, and the password boxes are never read or filled. Its
  // consent box is put to the person, to tick from the panel.
  const isSignUp = async (tabId, fields) =>
    !looksLikeApplication(fields) && fields.some(isEmail) && (await run(tabId, page.asksForNewPassword)) === true;

  async function fillEmail(tabId, fields) {
    const email = (await readDetails(storage))?.details.email;
    if (!email) return show(tabId, { mode: "error", note: NO_EMAIL });
    const boxes = fields.filter((field) => isEmail(field) && !field.filled);
    const { filled } = await typeIn(
      tabId,
      boxes.map(({ id }) => ({ id, value: email })),
    );
    const others = fields.filter((field) => !isEmail(field));
    const consent = (field) => isTick(field) && offerable(field);
    await show(tabId, {
      mode: "done",
      values: boxes.filter(({ id }) => filled.includes(id)).map(({ label }) => ({ label, value: email, ai: false })),
      open: others.filter((field) => consent(field) && !field.filled).map((field) => asQuestion(field, false)),
      left: ["Password", ...others.filter((field) => !consent(field)).map((field) => field.label)].filter(Boolean),
    });
  }

  async function fill(tabId, profile) {
    const stopKeepAlive = keepAlive();
    try {
      const form = await readForm(tabId);
      if (await isSignUp(tabId, form.fields)) return await fillEmail(tabId, form.fields);
      const placed = await placeHome(tabId, await attachResume(tabId, form));
      const saved = await readDetails(storage);
      const before = await addBlocks(tabId, placed, saved);
      const { frameId, fields: seen, attached } = before.form;
      const { added } = before;
      const read = await withChoices(tabId, seen, frameId);
      // College and job blocks are filled here from the saved lists. The server never sees them.
      const blocks = planBlocks(read, saved, before.kept);
      const { fields, early } = typedEarlier(read, blocks.keys, before.typed);
      // A site may empty its file box once it has the file.
      const empty = fields.filter((field) => !field.filled && !(field.resume && attached.length));
      if (empty.length === 0 && attached.length === 0 && early.length === 0) {
        await show(tabId, { mode: "done", note: "There is nothing empty to fill on this page." });
        return;
      }
      // The server has nothing to plan for a pair of buttons, and tick boxes are
      // only ever the person's pick.
      const unplanned = (field) => ["buttons", "checkbox", "checkboxes"].includes(field.type);
      const theirs = empty.filter(unplanned).map((field) => field.id);
      const asked = empty
        .filter((field) => !unplanned(field) && !blocks.blockOf.has(field.id))
        .map((field) => ({ ...field, resume: undefined, preset: undefined }));
      // With no plan, every empty question is still put to the person.
      const unfilled = (error) => ({ plan: [], left: asked.map(({ id }) => id), askable: [], note: error.message });
      const nothing = { plan: [], left: [], askable: [], note: null };
      const answered = asked.length ? await planFor(tabId, asked, profile, false).catch(unfilled) : nothing;
      const { askable, note } = answered;
      const rest = [...blocks.plan, ...withoutDialCode(answered.plan, fields)];
      const left = [...blocks.open, ...answered.left];
      const result = await typeIn(tabId, rest, frameId);
      const plan = [...early.map(({ id, value }) => ({ id, value, by: "code" })), ...rest];
      const filled = [...early.map(({ id }) => id), ...result.filled];
      const { failed } = result;
      // Another name would be kept as another college or job, so those are not offered to change.
      const again = (id, block) => {
        const field = fields.find((one) => one.id === id);
        if (blocks.naming.has(id) || !field || !offerable(field) || isTick(field)) return undefined;
        return asQuestion(field, askable.includes(id), block);
      };
      const typed = plan
        .filter((item) => filled.includes(item.id))
        .map(({ id, value, by }) => {
          const block = blocks.blockOf.get(id);
          const question = again(id, block);
          return { ...asValue(labelsOf(fields, [id])[0], value, by !== "code", block), ...(question && { question }) };
        });
      const open = fields.filter(({ id }) => left.includes(id) || failed.includes(id) || theirs.includes(id));
      await show(tabId, {
        mode: "done",
        ...(added && { saved: added }),
        values: [...attached, ...typed],
        open: open
          .filter(offerable)
          .map((field) => asQuestion(field, askable.includes(field.id), blocks.blockOf.get(field.id))),
        // A block's name can be swapped only if Parakh typed it.
        blocks: blocks.blocks.map(({ choices, ...block }) =>
          choices && filled.includes(block.id) ? { ...block, choices } : block,
        ),
        // A file or button with no label has no name to list.
        left: open
          .filter((field) => !offerable(field))
          .map((field) => field.label)
          .filter(Boolean),
        note,
      });
    } catch (error) {
      await show(tabId, { mode: "error", note: error.message }).catch(() => {});
    } finally {
      stopKeepAlive();
    }
  }

  // A later step of an application may ask only its own questions, so in a tab
  // that was filled, a short form on the same website counts, and so does a
  // consent page with a box or two to tick.
  const laterStep = (fields) => fields.length >= 3 || (fields.length > 0 && fields.every(isTick));
  const isForm = async (tabId, fields) =>
    looksLikeApplication(fields) ||
    fields.some(({ applying }) => applying) ||
    (laterStep(fields) && (await siteOf(tabId)) === (await readSites())[tabId]);

  async function worthAButton(tabId) {
    const fields = await readFields(tabId);
    return (await isForm(tabId, fields)) || (await isSignUp(tabId, fields));
  }

  // Runs one thing at a time in a tab, so a double press does it once.
  async function alone(tabId, work) {
    if (busy.has(tabId)) return fail("Parakh is still working on this page.");
    busy.add(tabId);
    const stopKeepAlive = keepAlive();
    try {
      return await work();
    } catch (error) {
      return failUnlessLocked(error);
    } finally {
      stopKeepAlive();
      busy.delete(tabId);
    }
  }

  return {
    watch: remember,

    // Is there an application form in front of the person?
    async detect() {
      try {
        const tabId = await activeTabId(chromeApi);
        const fields = await readFields(tabId);
        const signUp = await isSignUp(tabId, fields);
        if (signUp || !(await isForm(tabId, fields))) return { ok: true, data: { found: signUp, signUp } };
        const hasResume = Boolean(await readKeptResume(storage).catch(() => null));
        return { ok: true, data: { found: true, signUp, ...progressOf(fields, hasResume) } };
      } catch {
        return { ok: true, data: { found: false, signUp: false } }; // not a page Parakh can read
      }
    },

    // Answers as soon as the page says it is filling, so the popup can close.
    // `done` settles when the filling ends.
    async start(tabId) {
      const target = tabId ?? (await activeTabId(chromeApi));
      if (busy.has(target)) return fail("Parakh is already filling this page.");
      busy.add(target); // taken before the first await, so a double click fills once
      let done = null;
      try {
        const profile = await readProfile(storage);
        if (!profile) return fail("Add your resume in Parakh settings first.");
        await show(target, { mode: "busy" }).catch(() => {
          throw new Error(NO_ACCESS);
        });
        await remember(target);
        await onStart(target);
        done = fill(target, profile).finally(() => busy.delete(target));
        return { ok: true, done };
      } catch (error) {
        return failUnlessLocked(error);
      } finally {
        if (!done) busy.delete(target);
      }
    },

    // Writes long answers into the panel, not the page. The person reads them first.
    async draft(tabId, asked) {
      const target = tabId ?? (await activeTabId(chromeApi));
      return alone(target, async () => {
        const fields = await readFields(target);
        const panelId = new Map(); // the panel knows each box by its old number
        const wanted = asked.flatMap((one) => {
          const field = stillThere(fields, one);
          if (field?.type !== "textarea" && field?.type !== "text") return [];
          panelId.set(field.id, one.id);
          const points = one.points?.trim().slice(0, MAX_POINTS);
          return [points ? { ...field, points } : field];
        });
        if (wanted.length === 0) return fail(PAGE_CHANGED);
        const { plan, note } = await planFor(target, wanted, await readProfile(storage), true);
        if (plan.length === 0) return fail(note ?? "AI could not write this from your profile. Type your own answer.");
        return { ok: true, drafts: plan.map(({ id, value }) => ({ id: panelId.get(id), value })) };
      });
    },

    // Types what the person wrote into the page and keeps it for later forms.
    async save(tabId, answers) {
      const target = tabId ?? (await activeTabId(chromeApi));
      return alone(target, async () => {
        const { frameId, fields } = await readForm(target);
        const entries = answers
          .map(({ id, value, was, ...answer }) => ({
            ...stillThere(fields, { id, ...answer }),
            value,
            was,
            panelId: id,
          }))
          .filter((entry) => entry.id && offerable(entry));
        if (entries.length === 0) return fail(PAGE_CHANGED);
        const { url = "" } = await chromeApi.tabs.get(target);
        // What was ticked is said once and never kept.
        // Nor is an answer to one of several boxes with the same name, such as two
        // degrees: it would be typed into all of them next time.
        const namedOnce = ({ label }) => fields.filter((field) => field.label === label).length === 1;
        const details = await readDetails(storage);
        const blocks = planBlocks(fields, details).blockOf;
        const ticked = ["checkbox", "checkboxes"];
        const kept = entries.filter(
          (entry) => !ticked.includes(entry.type) && !blocks.has(entry.id) && namedOnce(entry),
        );
        // A block's boxes are remembered with its college or job instead.
        const learned = learnedEntries(fields, entries);
        for (const [name, list] of Object.entries(learned)) await learnEntries(storage, list, name);
        const { count, same } = await rememberAnswers(storage, kept, url);
        const { filled } = await typeIn(
          target,
          // was: the value they are changing, the only thing it may type over.
          entries.map(({ id, value, type, was }) => ({
            id,
            value,
            ...(type === "checkbox" && { agreed: true }),
            ...(was && { was }),
          })),
          frameId,
        );
        const typed = entries.filter(({ id }) => filled.includes(id));
        const inBlocks = typed.filter(({ id, type }) => blocks.has(id) && type !== "checkbox").length;
        return {
          ok: true,
          filled: typed.map(({ panelId }) => panelId),
          saved: count + (Object.values(learned).flat().length ? inBlocks : 0),
          ...(same && { same }),
        };
      });
    },

    // Gives blocks Parakh chose for another saved college or job.
    async swap(tabId, answers) {
      const target = tabId ?? (await activeTabId(chromeApi));
      return alone(target, async () => {
        const { frameId, fields } = await readForm(target);
        const details = await readDetails(storage);
        const picks = answers.flatMap((answer) => {
          const box = stillThere(fields, answer);
          return box ? [{ id: box.id, from: answer.from, to: answer.value, panelId: answer.id }] : [];
        });
        if (picks.length !== answers.length) return fail(PAGE_CHANGED);
        const { plan, open, blockOf } = swapBlocks(fields, details, picks);
        if (plan.length === 0) return fail(NOT_SAVED);
        const { filled, failed } = await typeIn(target, plan, frameId);
        // The panel goes on knowing each block by the id it already has.
        const panelBlock = (id) => {
          const block = blockOf.get(id);
          return { ...block, id: picks.find((pick) => pick.id === block.id).panelId };
        };
        return {
          ok: true,
          values: plan
            .filter(({ id, value }) => value && filled.includes(id))
            .map(({ id, value }) => asValue(labelsOf(fields, [id])[0], value, false, panelBlock(id))),
          open: fields
            .filter((field) => open.includes(field.id) && offerable(field))
            .map((field) => asQuestion(field, false, panelBlock(field.id))),
          missed: failed.length,
        };
      });
    },

    async dismiss(tabId) {
      await session.set(
        FILL_TABS_KEY,
        (await readTabs()).filter((id) => id !== tabId),
      );
      return { ok: true };
    },

    // A new page in a remembered tab gets the button again, if it has a form to
    // fill and Chrome still lets Parakh in.
    async onUpdated(tabId, change) {
      if (change.status !== "complete" || !(await readTabs()).includes(tabId)) return;
      for (const pause of LOOKS) {
        await wait(pause);
        const worth = await worthAButton(tabId).catch(() => false);
        if (worth) return void (await show(tabId, { mode: "button" }).catch(() => {}));
      }
    },
  };
}
