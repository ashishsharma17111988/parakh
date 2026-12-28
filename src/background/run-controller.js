// Owns the current review. The worker keeps going when the popup closes, and
// the record in session storage lets a reopened popup show the steps so far.
// The popup draws from that record, so this file never talks to the popup.

import { fail } from "../tools/result.js";
import { RUN_KEY, TRACE_KEY, applyEvent, finishRun, newRun, traceCopy, withRun } from "../agent/run-view.js";
import { createHider } from "../tools/privacy.js";

const INTERRUPTED = "The browser stopped the review before it finished. Start it again.";

// runReview({ page, onStep, signal }) runs the agent and resolves to its result.
// onFinished(run) gets the final record of a review that was not cancelled.
// loadHider() gives what takes this person's details out of the trace.
// keepAlive() stops Chrome from idling the worker out and returns a stop function.
export function createRunController({
  store,
  checkReady,
  jobPage,
  runReview,
  clock,
  newId,
  keepAlive,
  onFinished,
  loadHider = async () => createHider(),
}) {
  let live = null; // { abort, run } while a review is starting or running

  // Late events from a cancelled review are dropped here.
  function publish(review, run) {
    if (live !== review) return Promise.resolve();
    review.run = run;
    return store.set(RUN_KEY, run);
  }

  const keepForTrace = async (run, hide) =>
    store.set(TRACE_KEY, withRun((await store.get(TRACE_KEY)) ?? [], traceCopy(run, hide)));

  // Resolves to the final record, or null when the review was already over.
  async function finish(review, outcome) {
    if (live !== review) return null;
    const run = finishRun(review.run, outcome, review.hide);
    const written = publish(review, run);
    live = null;
    await written;
    await keepForTrace(run, review.hide);
    return run;
  }

  async function execute(review, page) {
    const stopKeepAlive = keepAlive();
    try {
      const result = await runReview({
        page,
        signal: review.abort.signal,
        onStep: (event) => void publish(review, applyEvent(review.run, event, review.hide)),
      });
      const run = await finish(review, result);
      // The rating is already shown, so a failure here must not replace it.
      if (run) await onFinished(run).catch(() => {});
    } catch {
      await finish(review, { status: "error", error: "The review stopped unexpectedly. Try again." });
    } finally {
      stopKeepAlive();
    }
  }

  return {
    // cutOk: the person asked for a review of a page that could not be opened in full.
    async start({ pastedText, cutOk }) {
      if (live) return fail("A review is already running.");
      const review = { abort: new AbortController(), run: null };
      live = review; // taken before the first await, so a double click starts one review
      try {
        const ready = await checkReady();
        // Read the page now: it is the one the user clicked on, even if they switch tabs later.
        const page = ready.ok ? await jobPage({ pastedText }) : ready;
        // Asked before the model is, so no call is spent on half a job.
        const stop = !page.ok
          ? page
          : page.data.cut && !cutOk
            ? { ...fail("The description looks cut off."), cut: true }
            : null;
        if (stop) {
          live = null;
          return stop;
        }
        review.hide = await loadHider();
        await publish(review, newRun({ id: newId(), startedAt: clock.now().toISOString() }));
        execute(review, page);
        return { ok: true };
      } catch (error) {
        live = null;
        throw error;
      }
    },

    async cancel() {
      if (!live?.run) return fail("No review is running.");
      const review = live;
      const written = finish(review, { status: "cancelled" });
      review.abort.abort();
      await written;
      return { ok: true };
    },

    async restore(run) {
      if (live) return false;
      await store.set(RUN_KEY, run);
      return true;
    },

    // A record that says running with no live review means Chrome stopped the worker.
    async current() {
      if (live?.run) return live.run;
      const run = (await store.get(RUN_KEY)) ?? null;
      if (run?.status !== "running" || live) return run;
      const stopped = finishRun(run, { status: "error", error: INTERRUPTED });
      await store.set(RUN_KEY, stopped);
      await keepForTrace(stopped, await loadHider());
      return stopped;
    },
  };
}
