// Fills the application form in one tab when the person asks. It reads the
// questions, lets the server plan the answers, types them in and offers the rest
// on the page: the person types them, or presses Draft with AI, which alone
// costs money. What they save is used on later forms. A resume file they
// uploaded is attached too. Only a choice being made is
// clicked, and nothing is submitted (ADR 0005). Tabs that got the button are
// remembered, so the next page of the same website gets it too: activeTab
// lasts until the person moves to another website.

import { answersFor, cleanQuestion, neverSave, readSaved, rememberAnswers } from "../tools/answer-bank.js";
import { readDetails } from "../tools/details.js";
import { openFillCache } from "../tools/fill-cache.js";
import { modelField } from "../tools/model-choice.js";
import { readProfile } from "../tools/profile.js";
import { readKeptResume } from "../tools/resume-file.js";

export const FILL_TABS_KEY = "fillTabs";
const FILL_SITES_KEY = "fillSites"; // the website each of those tabs was on
const NO_ACCESS = "Parakh cannot reach this page. Click the Parakh icon while the form is open.";
const fail = (error) => ({ ok: false, error });

const isEmail = ({ type, label }) => type === "email" || (type === "text" && /e-?mail/i.test(label));
// An application form takes a resume, or asks at least two of who you are. A
// comment box with attachments, a search or a sign-in does neither.
const WHO_YOU_ARE = [isEmail, ({ label }) => /\bname\b/i.test(label), ({ label }) => /phone|mobile/i.test(label)];
export const looksLikeApplication = (fields) =>
  fields.length >= 3 &&
  (fields.some(({ resume }) => resume) || WHO_YOU_ARE.filter((asks) => fields.some(asks)).length >= 2);

// A site that reads an attached resume redraws its form, wiping what was typed
// meanwhile. The form has settled once it looks the same this many times over.
const SETTLE = { every: 1500, same: 3, most: 8 };
// A form drawn by script can appear after the page says it has loaded.
const LOOKS = [0, 1500];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const hostOf = (url = "") => (URL.canParse(url) ? new URL(url).host : "");

const NO_EMAIL = "Add your email under Your details in Parakh settings first.";

const labelsOf = (fields, ids) => fields.filter((field) => ids.includes(field.id)).map((field) => field.label);
// Ticking a lone box is consent, a file is theirs to attach, a secret is never asked for here,
// and a button pair still listed as buttons would send the form.
const answerable = ({ type, label }) => !["checkbox", "file", "buttons"].includes(type) && !neverSave(label);
// What the popup says about the form: how much is in, and what Fill cannot do.
function progressOf(fields, hasResume) {
  const theirs = (field) => !field.filled && !answerable(field) && !(field.resume && hasResume);
  return {
    filled: fields.filter((field) => field.filled).length,
    total: fields.length,
    yours: fields
      .filter(theirs)
      .map((field) => field.label)
      .filter(Boolean),
  };
}
// The panel sends ids back, and the label must still match. A form that added or
// dropped a box has new numbers, so then the label alone does, if only one has it.
function stillThere(fields, asked) {
  const named = fields.filter(({ label }) => label === asked.label);
  return named.find(({ id }) => id === asked.id) ?? (named.length === 1 ? named[0] : undefined);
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

  async function inject(tabId, func, args = [], frameId = 0) {
    const target = { tabId, ...(frameId && { frameIds: [frameId] }) };
    const [injection] = await chromeApi.scripting.executeScript({ target, func, args });
    return injection?.result;
  }
  const show = (tabId, state) => inject(tabId, page.showPanel, [state]);

  const activeTab = async () => (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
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
      fields: known.rest,
      ...about,
      answers: { ...about.answers, ...typed },
      useAi,
      ...(await modelField(storage)),
    });
    await cache.keep(known.rest, reply.asked ?? [], reply.plan);
    return {
      plan: [...known.plan, ...reply.plan],
      left: [...known.left, ...reply.left],
      askable: reply.askable ?? [],
      note: reply.note,
    };
  }

  // Many career pages hold the form in a frame from the hiring system. Only a
  // frame that asks for a resume counts, so an advert's sign-up box is left alone.
  async function readForm(tabId) {
    const top = (await inject(tabId, page.readFields)) ?? [];
    if (looksLikeApplication(top)) return { frameId: 0, fields: top };
    const target = { tabId, allFrames: true };
    const frames = await chromeApi.scripting.executeScript({ target, func: page.readFields }).catch(() => []);
    const held = frames.find(
      ({ frameId, result }) => frameId && result?.some(({ resume }) => resume) && looksLikeApplication(result),
    );
    return held ? { frameId: held.frameId, fields: held.result } : { frameId: 0, fields: top };
  }
  const readFields = async (tabId) => (await readForm(tabId)).fields;
  const typeIn = async (tabId, plan, frameId) =>
    (await inject(tabId, page.fillFields, [plan], frameId)) ?? { filled: [], failed: [] };

  // Opens each empty dropdown the site draws itself, to learn what it offers.
  // One that offers nothing until typed in stays a box to type in.
  async function withChoices(tabId, fields, frameId) {
    const combos = fields.filter((field) => field.combo && !field.filled);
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

  // A short create-account page gets the saved email and nothing else. Nothing
  // is sent to the server, and the password boxes are never read or filled.
  const isSignUp = async (tabId, fields) =>
    !looksLikeApplication(fields) && fields.some(isEmail) && (await inject(tabId, page.asksForNewPassword)) === true;

  async function fillEmail(tabId, fields) {
    const email = (await readDetails(storage))?.details.email;
    if (!email) return show(tabId, { mode: "error", note: NO_EMAIL });
    const boxes = fields.filter((field) => isEmail(field) && !field.filled);
    const { filled } = await typeIn(
      tabId,
      boxes.map(({ id }) => ({ id, value: email })),
    );
    await show(tabId, {
      mode: "done",
      values: boxes.filter(({ id }) => filled.includes(id)).map(({ label }) => ({ label, value: email, ai: false })),
      open: [],
      left: ["Password", ...fields.filter((field) => !isEmail(field)).map((field) => field.label)].filter(Boolean),
    });
  }

  async function fill(tabId, profile) {
    const stopKeepAlive = keepAlive();
    try {
      const form = await readForm(tabId);
      if (await isSignUp(tabId, form.fields)) return await fillEmail(tabId, form.fields);
      const { frameId, fields: seen, attached } = await attachResume(tabId, form);
      const fields = await withChoices(tabId, seen, frameId);
      // A site may empty its file box once it has the file.
      const empty = fields.filter((field) => !field.filled && !(field.resume && attached.length));
      if (empty.length === 0 && attached.length === 0) {
        await show(tabId, { mode: "done", note: "There is nothing empty to fill on this page." });
        return;
      }
      // The server has nothing to plan for a pair of buttons, and tick boxes are
      // only ever the person's pick.
      const unplanned = (field) => ["buttons", "checkboxes"].includes(field.type);
      const theirs = empty.filter(unplanned).map((field) => field.id);
      const asked = empty.filter((field) => !unplanned(field)).map((field) => ({ ...field, resume: undefined }));
      const { plan, left, askable, note } = await planFor(tabId, asked, profile, false);
      const { filled, failed } = await typeIn(tabId, plan, frameId);
      const typed = plan
        .filter((item) => filled.includes(item.id))
        .map((item) => ({ label: labelsOf(fields, [item.id])[0], value: item.value, ai: item.by !== "code" }));
      const values = [...attached, ...typed];
      const open = fields.filter(({ id }) => left.includes(id) || failed.includes(id) || theirs.includes(id));
      await show(tabId, {
        mode: "done",
        values,
        open: open.filter(answerable).map(({ id, label, type, options, required }) => ({
          id,
          label,
          type,
          options,
          required,
          draft: askable.includes(id),
        })),
        // A file or button with no label has no name to list.
        left: open
          .filter((field) => !answerable(field))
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

  // Is there something here for the button? A later step of the same website
  // may ask only its own questions, so any short form there counts.
  async function worthAButton(tabId) {
    const fields = await readFields(tabId);
    if (looksLikeApplication(fields) || (await isSignUp(tabId, fields))) return true;
    return fields.length >= 3 && (await siteOf(tabId)) === (await readSites())[tabId];
  }

  // Runs one thing at a time in a tab, so a double press does it once.
  async function alone(tabId, work) {
    if (busy.has(tabId)) return fail("Parakh is still working on this page.");
    busy.add(tabId);
    const stopKeepAlive = keepAlive();
    try {
      return await work();
    } catch (error) {
      if (error.code === "vault_locked") throw error;
      return fail(error.message);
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
        const tabId = await activeTab();
        const fields = await readFields(tabId);
        const signUp = await isSignUp(tabId, fields);
        if (signUp || !looksLikeApplication(fields)) return { ok: true, data: { found: signUp, signUp } };
        const hasResume = Boolean(await readKeptResume(storage).catch(() => null));
        return { ok: true, data: { found: true, signUp, ...progressOf(fields, hasResume) } };
      } catch {
        return { ok: true, data: { found: false, signUp: false } }; // not a page Parakh can read
      }
    },

    // Answers as soon as the page says it is filling, so the popup can close.
    // `done` settles when the filling ends.
    async start(tabId) {
      const target = tabId ?? (await activeTab());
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
        if (error.code === "vault_locked") throw error;
        return fail(error.message);
      } finally {
        if (!done) busy.delete(target);
      }
    },

    // Writes long answers into the panel, not the page. The person reads them first.
    async draft(tabId, asked) {
      const target = tabId ?? (await activeTab());
      return alone(target, async () => {
        const fields = await readFields(target);
        const panelId = new Map(); // the panel knows each box by its old number
        const wanted = asked.flatMap((one) => {
          const field = stillThere(fields, one);
          if (field?.type !== "textarea" && field?.type !== "text") return [];
          panelId.set(field.id, one.id);
          return [field];
        });
        if (wanted.length === 0) return fail("The page has changed. Press Fill this page again.");
        const { plan, note } = await planFor(target, wanted, await readProfile(storage), true);
        if (plan.length === 0) return fail(note ?? "AI could not write this from your profile. Type your own answer.");
        return { ok: true, drafts: plan.map(({ id, value }) => ({ id: panelId.get(id), value })) };
      });
    },

    // Types what the person wrote into the page and keeps it for later forms.
    async save(tabId, answers) {
      const target = tabId ?? (await activeTab());
      return alone(target, async () => {
        const { frameId, fields } = await readForm(target);
        const entries = answers
          .map((answer) => ({ ...stillThere(fields, answer), value: answer.value, panelId: answer.id }))
          .filter((entry) => entry.id && answerable(entry));
        if (entries.length === 0) return fail("The page has changed. Press Fill this page again.");
        const { url = "" } = await chromeApi.tabs.get(target);
        // What was ticked is said once and never kept.
        const kept = entries.filter(({ type }) => type !== "checkboxes");
        const saved = await rememberAnswers(storage, kept, url);
        const { filled } = await typeIn(
          target,
          entries.map(({ id, value }) => ({ id, value })),
          frameId,
        );
        const typed = entries.filter(({ id }) => filled.includes(id));
        return { ok: true, filled: typed.map(({ panelId }) => panelId), saved };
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
