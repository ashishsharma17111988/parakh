// Owns the current review. The worker keeps going when the popup closes, and
// the record in session storage lets a reopened popup show the steps so far.
// The popup draws from that record, so this file never talks to the popup.

import { RUN_KEY, applyEvent, finishRun, newRun } from "../agent/run-view.js";

// The server refuses shorter pages for the same reason.
export const MIN_PAGE_CHARS = 80;
export const MAX_PASTED_CHARS = 50_000;
const INTERRUPTED = "Chrome stopped the review before it finished. Start it again.";
const fail = (error) => ({ ok: false, error });

// offerPaste tells the popup to show the box for pasting the job text.
const unreadable = (error) => ({ ok: false, error, offerPaste: true });

function pastedPage(text) {
  if (typeof text !== "string" || text.trim().length < MIN_PAGE_CHARS) {
    return fail(`Paste the whole job description, at least ${MIN_PAGE_CHARS} characters.`);
  }
  if (text.length > MAX_PASTED_CHARS)
    return fail(`That text is too long. Paste only the job description, at most ${MAX_PASTED_CHARS} characters.`);
  return { ok: true, data: { title: "Pasted job text", url: "", text } };
}

// runReview({ page, onStep, signal }) runs the agent and resolves to its result.
// onFinished(run) gets the final record of a review that was not cancelled.
// keepAlive() stops Chrome from idling the worker out and returns a stop function.
export function createRunController({ store, checkReady, readPage, runReview, clock, newId, keepAlive, onFinished }) {
  async function openPage() {
    const page = await readPage();
    if (!page.ok) return unreadable(page.error);
    return page.data.text.trim().length < MIN_PAGE_CHARS
      ? unreadable("This page has almost no text Parakh can read. Paste the job text below.")
      : page;
  }

  let live = null; // { abort, run } while a review is starting or running

  // Late events from a cancelled review are dropped here.
  function publish(review, run) {
    if (live !== review) return Promise.resolve();
    review.run = run;
    return store.set(RUN_KEY, run);
  }

  // Resolves to the final record, or null when the review was already over.
  async function finish(review, outcome) {
    if (live !== review) return null;
    const run = finishRun(review.run, outcome);
    const written = publish(review, run);
    live = null;
    await written;
    return run;
  }

  async function execute(review, page) {
    const stopKeepAlive = keepAlive();
    try {
      const result = await runReview({
        page,
        signal: review.abort.signal,
        onStep: (event) => void publish(review, applyEvent(review.run, event)),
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
    async start({ pastedText }) {
      if (live) return fail("A review is already running.");
      const review = { abort: new AbortController(), run: null };
      live = review; // taken before the first await, so a double click starts one review
      try {
        const ready = await checkReady();
        // Read the page now: it is the one the user clicked on, even if they switch tabs later.
        const page = !ready.ok ? ready : pastedText === undefined ? await openPage() : pastedPage(pastedText);
        if (!page.ok) {
          live = null;
          return page;
        }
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

    // A record that says running with no live review means Chrome stopped the worker.
    async current() {
      if (live?.run) return live.run;
      const run = (await store.get(RUN_KEY)) ?? null;
      if (run?.status !== "running" || live) return run;
      const stopped = finishRun(run, { status: "error", error: INTERRUPTED });
      await store.set(RUN_KEY, stopped);
      return stopped;
    },
  };
}
