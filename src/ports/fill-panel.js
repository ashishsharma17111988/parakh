// The button Parakh leaves on an application page, and what it says after
// filling. It runs inside the web page through chrome.scripting.executeScript,
// so it must stay self contained: no imports and no outside variables. All text
// goes in as text, and only a real click of the person counts.

// state: { mode: "button" | "busy" | "done" | "error", filled, values, left, ask, note }
export function showFillPanel(state) {
  const HOST = "parakh-fill";
  const SHOWN = 6;
  let host = document.querySelector(HOST);
  if (!host) {
    host = document.createElement(HOST);
    host.attachShadow({ mode: "open" });
    document.documentElement.append(host);
  }

  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const style = make(
    "style",
    `:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;font:14px/1.5 system-ui,sans-serif;color:#141824}
    .box{display:flex;flex-direction:column;gap:8px;width:280px;max-height:60vh;overflow:auto;padding:14px 16px;background:#fff;border:1px solid #d5d8e0;border-top:4px solid #0f766e;border-radius:14px;box-shadow:0 10px 30px rgb(0 0 0/20%)}
    .pill{display:flex;gap:4px;padding:4px;background:#0f766e;border-radius:999px;box-shadow:0 6px 18px rgb(0 0 0/25%)}
    button{border:0;border-radius:999px;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer;background:none;color:inherit}
    .pill button{color:#fff}
    .primary{background:#0f766e;color:#fff}
    .quiet{color:#0f766e}
    .head{display:flex;justify-content:space-between;align-items:center;gap:8px}
    p{margin:0;color:#5d6679;overflow-wrap:anywhere}
    .left{color:#93590c}
    .row{border-top:1px solid #e6e8ef;padding-top:8px}
    .question{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#5d6679;overflow-wrap:anywhere}
    .question b{color:#93590c;white-space:nowrap}
    .value{color:#141824;white-space:pre-wrap}
    button:focus-visible{outline:2px solid #14b8a6;outline-offset:2px}`,
  );

  const press = (text, step, attributes = {}) => {
    const button = make("button", text, attributes.className);
    button.type = "button";
    if (attributes.label) button.setAttribute("aria-label", attributes.label);
    button.addEventListener("click", async (event) => {
      if (!event.isTrusted) return; // a page cannot press it for the person
      if (step === "dismiss") host.remove();
      const reply = await chrome.runtime.sendMessage({ action: "form", step });
      if (reply && !reply.ok) showFillPanel({ mode: "error", note: reply.error });
    });
    return button;
  };
  const close = () => press("×", "dismiss", { label: "Remove the Parakh button" });
  const names = (title, list, className) => {
    if (!list?.length) return [];
    const more = list.length > SHOWN ? ` and ${list.length - SHOWN} more` : "";
    return [make("p", `${title}: ${list.slice(0, SHOWN).join(", ")}${more}`, className)];
  };

  const box = make("div", "", state.mode === "button" ? "pill" : "box");
  box.setAttribute("role", "status");
  if (state.mode === "button") {
    box.append(press("Fill this page", "fill"), close());
  } else {
    const titles = {
      busy: "Filling this page...",
      done: `Parakh filled ${state.filled} ${state.filled === 1 ? "field" : "fields"}`,
      error: "Parakh could not fill this page",
    };
    const head = make("div", "", "head");
    head.append(make("strong", titles[state.mode]), close());
    box.append(head);
    if (state.mode === "done") box.append(make("p", "Check them, then send the form yourself."));
    // Every value typed, so nothing has to be hunted for in the form.
    for (const { label, value, ai } of state.values ?? []) {
      const question = make("div", "", "question");
      question.append(make("span", label), make("b", ai ? "AI, check this" : ""));
      const row = make("div", "", "row");
      row.append(question, make("p", value, "value"));
      box.append(row);
    }
    box.append(...names("Left for you", state.left, "left"));
    if (state.note) box.append(make("p", state.note));
    if (state.mode !== "busy") {
      // AI costs money, so it is asked only when the person presses for it.
      if (state.ask) {
        const questions = state.ask === 1 ? "question" : "questions";
        box.append(press(`Ask AI for ${state.ask} ${questions}`, "ask", { className: "primary" }));
      }
      box.append(press("Fill this page", "fill", { className: state.ask ? "quiet" : "primary" }));
    }
  }
  host.shadowRoot.replaceChildren(style, box);
}
