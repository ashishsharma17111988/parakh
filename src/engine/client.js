// The browser engine, answering as the server does, so the extension can use
// either (ADR 0028). Reviews are held in memory only and dropped once read:
// they hold a resume.

import { checkModel } from "./connection.js";
import { draftDetails } from "./details.js";
import { findSkills } from "./find-skills.js";
import { fillForm } from "./forms.js";
import { installedModels } from "./model/ollama.js";
import { createModel, serviceOrigin } from "./model/providers.js";
import { runReview } from "./review.js";
import { suggestLine } from "./suggest.js";

const GONE = "This review is no longer here. Review the job again.";
export const STOPPED = "The review stopped unexpectedly. Try again.";
export const ASK_FIRST = "Press Test connection and allow access, and Parakh lists the models you have.";
const UNFINISHED = "running";

export function createBrowserAgent({
  http,
  wait,
  newId = () => crypto.randomUUID(),
  now = () => new Date(),
  permissions,
}) {
  const jobs = new Map(); // id to {job, abort}

  // Cancelling a review also ends the call that is waiting for the model.
  const modelFor = (choice, signal) => {
    const cancellable = (url, options) => http(url, { ...options, signal: AbortSignal.any([options.signal, signal]) });
    return createModel(choice ?? {}, { http: signal ? cancellable : http, wait });
  };

  async function run(job, request) {
    try {
      const result = await runReview({
        ...request,
        now,
        onStep: (event) => job.events.push(event),
      });
      if (job.status === UNFINISHED) Object.assign(job, { status: result.status, error: result.error ?? null });
      job.match = result.match;
    } catch (error) {
      // The kind only: a message may quote what was being read.
      console.error(`Review failed: ${error.name}`);
      if (job.status === UNFINISHED) Object.assign(job, { status: "error", error: STOPPED });
    }
  }

  return {
    // Ask for this before anything else in a click, or the browser will not show its prompt.
    async askAccess(choice) {
      const origin = serviceOrigin(choice);
      if (origin) await permissions.request({ origins: [origin] });
    },

    async add({ page, profile, model, maxCalls }) {
      const abort = new AbortController();
      const llm = modelFor(model, abort.signal);
      const job = { id: newId(), status: UNFINISHED, events: [], match: null, error: null };
      jobs.set(job.id, { job, abort });
      run(job, { page, profile, llm, maxCalls });
      return { id: job.id };
    },

    async get(id) {
      const held = jobs.get(id);
      if (!held) throw new Error(GONE);
      if (held.job.status !== UNFINISHED) jobs.delete(id);
      return { ...held.job, events: [...held.job.events] };
    },

    async cancel(id) {
      const held = jobs.get(id);
      if (!held || held.job.status !== UNFINISHED) throw new Error(GONE);
      held.job.status = "cancelled";
      held.abort.abort();
      jobs.delete(id);
      return { status: "cancelled" };
    },

    async testConnection({ model } = {}) {
      await checkModel(modelFor(model));
      return { ok: true };
    },

    async ollamaModels() {
      const allowed = await permissions.contains({ origins: [serviceOrigin({ provider: "ollama" })] });
      if (!allowed) throw new Error(ASK_FIRST);
      return installedModels(http);
    },

    suggest: ({ skill, done, model }) => suggestLine({ skill, done, llm: modelFor(model) }),
    draftDetails: ({ profile, answers, model }) => draftDetails({ profile, answers, llm: modelFor(model) }),
    findSkills: ({ profile, model }) => findSkills({ profile, llm: modelFor(model) }),
    fillForm: ({ model, ...request }) => fillForm({ ...request, makeLlm: () => modelFor(model), now }),
  };
}
