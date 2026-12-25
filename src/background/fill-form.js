// Fills the application form in one tab when the person asks. AI is used only
// when they press Ask AI, since it costs money. It reads the
// questions, lets the server plan the answers, types them in and says what is
// left. Nothing here clicks or submits (ADR 0005). Tabs that got the button are
// remembered, so the next page of the same website gets it too: activeTab
// lasts until the person moves to another website.

import { readDetails } from "../tools/details.js";
import { openFillCache } from "../tools/fill-cache.js";
import { modelField } from "../tools/model-choice.js";
import { readProfile } from "../tools/profile.js";

export const FILL_TABS_KEY = "fillTabs";
const NO_ACCESS = "Parakh cannot reach this page. Click the Parakh icon while the form is open.";
const fail = (error) => ({ ok: false, error });

// An application form asks who you are. A search box or a sign-in does not.
export const looksLikeApplication = (fields) =>
  fields.length >= 3 && fields.some(({ type, label }) => type === "file" || /name|e-?mail|phone|resume/i.test(label));

const labelsOf = (fields, ids) => fields.filter((field) => ids.includes(field.id)).map((field) => field.label);

// page holds the three functions that run inside the web page.
export function createFillForm({ chromeApi, page, storage, session, server, keepAlive }) {
  const busy = new Set();

  async function inject(tabId, func, args = []) {
    const [injection] = await chromeApi.scripting.executeScript({ target: { tabId }, func, args });
    return injection?.result;
  }
  const show = (tabId, state) => inject(tabId, page.showPanel, [state]);

  const activeTab = async () => (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
  const readTabs = async () => (await session.get(FILL_TABS_KEY)) ?? [];
  const remember = async (tabId) => session.set(FILL_TABS_KEY, [...new Set([...(await readTabs()), tabId])]);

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
    const cache = await openFillCache(session, { basis: about, url });
    const known = cache.split(fields);
    if (known.rest.length === 0) return { plan: known.plan, left: known.left, askable: [], note: null };

    const reply = await server.fillForm({ fields: known.rest, ...about, useAi, ...(await modelField(storage)) });
    await cache.keep(known.rest, reply.asked ?? [], reply.plan);
    return {
      plan: [...known.plan, ...reply.plan],
      left: [...known.left, ...reply.left],
      askable: reply.askable ?? [],
      note: reply.note,
    };
  }

  async function fill(tabId, profile, useAi) {
    const stopKeepAlive = keepAlive();
    try {
      const fields = (await inject(tabId, page.readFields)) ?? [];
      const empty = fields.filter((field) => !field.filled);
      if (empty.length === 0) {
        await show(tabId, { mode: "done", filled: 0, note: "There is nothing empty to fill on this page." });
        return;
      }
      const { plan, left, askable, note } = await planFor(tabId, empty, profile, useAi);
      const { filled, failed } = (await inject(tabId, page.fillFields, [plan])) ?? { filled: [], failed: [] };
      const values = plan
        .filter((item) => filled.includes(item.id))
        .map((item) => ({ label: labelsOf(fields, [item.id])[0], value: item.value, ai: item.by !== "code" }));
      await show(tabId, {
        mode: "done",
        filled: filled.length,
        values,
        left: labelsOf(fields, [...left.filter((id) => !askable.includes(id)), ...failed]),
        ask: askable.length,
        note,
      });
    } catch (error) {
      await show(tabId, { mode: "error", note: error.message }).catch(() => {});
    } finally {
      stopKeepAlive();
    }
  }

  return {
    // Is there an application form in front of the person?
    async detect() {
      try {
        return { ok: true, data: { found: looksLikeApplication(await inject(await activeTab(), page.readFields)) } };
      } catch {
        return { ok: true, data: { found: false } }; // not a page Parakh can read
      }
    },

    // Answers as soon as the page says it is filling, so the popup can close.
    // `done` settles when the filling ends.
    async start(tabId, { useAi = false } = {}) {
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
        done = fill(target, profile, useAi).finally(() => busy.delete(target));
        return { ok: true, done };
      } catch (error) {
        if (error.code === "vault_locked") throw error;
        return fail(error.message);
      } finally {
        if (!done) busy.delete(target);
      }
    },

    async dismiss(tabId) {
      await session.set(
        FILL_TABS_KEY,
        (await readTabs()).filter((id) => id !== tabId),
      );
      return { ok: true };
    },

    // A new page in a remembered tab gets the button again, if Chrome still lets Parakh in.
    async onUpdated(tabId, change) {
      if (change.status !== "complete" || !(await readTabs()).includes(tabId)) return;
      await show(tabId, { mode: "button" }).catch(() => {});
    },
  };
}
