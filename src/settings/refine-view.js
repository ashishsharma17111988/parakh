// While AI refines the details, a dialog covers the page so nothing can be
// pressed. Afterwards it says how it went and points at the next step.
import { el, withChildren } from "../ui/dom.js";

const STEPS = ["Reading your resume...", "Writing your answers...", "Checking the facts..."];
const DONE = "\u2713 AI refinement is done.";

function buildCover() {
  const lines = el("small", "", { "aria-hidden": "true" });
  lines.append(...STEPS.map((step) => el("span", step)));
  const bar = withChildren(el("div", "", { class: "magic-bar", "aria-hidden": "true" }), el("i"));
  const words = withChildren(el("div"), el("strong", "AI is working its magic"), lines, bar);
  const spark = el("span", "\u2726", { class: "magic-spark", "aria-hidden": "true" });
  const cover = el("dialog", "", { class: "magic", "aria-label": "AI is working" });
  cover.append(spark, words);
  cover.addEventListener("cancel", (event) => event.preventDefault()); // Esc waits too
  return cover;
}

export function createRefineView({ status, approve }) {
  const cover = buildCover();
  const tip = el("span", "Check these, then approve and save", { class: "next-tip", role: "note" });
  document.body.append(cover);

  function reset() {
    status.classList.remove("done", "failed");
    approve.classList.remove("glow");
    tip.remove();
  }

  return {
    reset,
    start: () => cover.showModal(),
    finish(worked) {
      cover.close();
      status.classList.add(worked ? "done" : "failed");
      if (!worked) return void (status.textContent = `\u2715 ${status.textContent}`);
      status.textContent = DONE;
      approve.classList.add("glow");
      approve.parentElement.after(tip);
      approve.focus();
    },
  };
}
