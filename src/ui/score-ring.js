// The round score, the same everywhere a job is shown.

import { matchBand } from "../tracker/summary.js";
import { el, withChildren } from "./dom.js";

const RING_COLOURS = { good: "#12b76a", fair: "#f79009", low: "#f04438" };

export function scoreRing(score, { spoken = "" } = {}) {
  const value = el("span", String(score ?? "-"), spoken ? { class: "score" } : {});
  if (spoken) value.append(el("span", ` ${spoken}`, { class: "hidden-text" }));
  const node = withChildren(el("div", "", { class: "ring" }), value);
  // Set through the style object, which the page's security policy allows.
  const filled = score === undefined ? "var(--line) 100%" : `${RING_COLOURS[matchBand(score).tone]} ${score}%`;
  node.style.background = `conic-gradient(${filled}, var(--line) 0)`;
  return node;
}
