// The button Parakh leaves on an application page, and what it says after
// filling. It runs inside the web page through chrome.scripting.executeScript,
// so it must stay self contained: no imports and no outside variables. All text
// goes in as text, and only a real click of the person counts.

// state: { mode: "button" | "busy" | "done" | "error" | "applied" | "follow" | "closed", values, open, blocks, left, note }
// values: what was typed. open: [{ id, label, type, options, required, draft }]
// for the person to answer here. left: names of what only they can do.
// blocks: [{ id, label, title, choices, pick }], one per college or job on the
// form. A question names its block, and choices are offered where Parakh chose.
// saved: what Save or a swap just did, said at the top.
export function showFillPanel(given) {
  const HOST = "parakh-fill";
  const NO_ANSWER = "Parakh did not answer.";
  const TYPED = ["number", "email", "tel", "url", "date", "month"];
  const SPOT = "fillSpot"; // local: where the person dragged the box to
  const HANDLE = ".brand, .pill";
  const STEP = 16;
  const ARROWS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

  // Held inside the window. It has to beat the rule that lifts it over the icon.
  function place(box, { right, bottom }) {
    const { width, height } = box.getBoundingClientRect();
    const within = (value, room) => Math.min(Math.max(value, 0), Math.max(room, 0));
    const spot = {
      right: within(right, document.documentElement.clientWidth - width),
      bottom: within(bottom, window.innerHeight - height),
    };
    box.style.setProperty("right", `${spot.right}px`, "important");
    box.style.setProperty("bottom", `${spot.bottom}px`, "important");
    box.dataset.moved = "yes";
    return spot;
  }
  const shownAt = (box) => {
    const { right, bottom } = box.getBoundingClientRect();
    return { right: document.documentElement.clientWidth - right, bottom: window.innerHeight - bottom };
  };
  // After the extension is reloaded an old page can no longer read or save.
  const local = async (work) => {
    try {
      return await work(chrome.storage.local);
    } catch {
      return undefined;
    }
  };
  const keep = (spot) => local((store) => store.set({ [SPOT]: spot }));

  // Dragged by its header, or by the small button, and by the arrow keys.
  function makeMovable(box) {
    let start = null;
    let dragged = false;
    const root = box.shadowRoot;
    root.addEventListener("pointerdown", (event) => {
      if (!event.isTrusted || event.button !== 0 || !event.target.closest(HANDLE)) return;
      dragged = false;
      start = { x: event.clientX, y: event.clientY, from: shownAt(box) };
      // The pointer outruns the box, so its moves must keep coming here.
      event.target.setPointerCapture(event.pointerId);
    });
    root.addEventListener("pointermove", (event) => {
      if (!start) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      // A shaky click is still a click.
      if (!dragged && Math.hypot(x, y) <= 5) return;
      dragged = true;
      place(box, { right: start.from.right - x, bottom: start.from.bottom - y });
    });
    const drop = () => {
      if (start && dragged) keep(shownAt(box));
      start = null;
    };
    root.addEventListener("pointerup", drop);
    root.addEventListener("pointercancel", drop);
    // The click that ends a drag presses nothing.
    root.addEventListener("click", (event) => dragged && event.stopImmediatePropagation(), true);
    root.addEventListener("keydown", (event) => {
      dragged = false;
      if (!event.isTrusted || !Object.hasOwn(ARROWS, event.key) || !event.target.closest(HANDLE)) return;
      event.preventDefault();
      const [x, y] = ARROWS[event.key];
      const { right, bottom } = shownAt(box);
      keep(place(box, { right: right + x * STEP, bottom: bottom + y * STEP }));
    });
  }

  let host = document.querySelector(HOST);
  if (!host) {
    host = document.createElement(HOST);
    host.attachShadow({ mode: "open" });
    makeMovable(host);
    document.documentElement.append(host);
    const made = host;
    local((store) => store.get(SPOT)).then((saved) => saved?.[SPOT] && place(made, saved[SPOT]));
  }

  // Kept on the box between two draws, where the page cannot see it.
  const held = given.mode === "busy" ? null : host.carry;
  if (held) host.carry = null;

  const plural = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;
  // What the box showed before the page was filled again stays with it.
  function withCarried(kept) {
    if (!kept || given.mode !== "done") return given;
    const { values, blocks, saved } = kept;
    const unanswered = (given.open ?? []).filter(({ type }) => type !== "checkbox").length;
    const still = unanswered ? ` ${plural(unanswered, "question")} still open.` : "";
    return {
      ...given,
      values: [...values, ...(given.values ?? [])],
      // A college Parakh chose can still be swapped, though its box is now filled.
      blocks: given.blocks?.map((block) => {
        const before = blocks.find((one) => one.id === block.id && one.title === block.title && one.choices);
        return before && !block.choices ? { ...block, choices: before.choices, pick: before.pick } : block;
      }),
      note: given.values ? given.note : undefined,
      saved: saved && `${saved}${still}`,
    };
  }
  const state = withCarried(held);

  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const style = make(
    "style",
    `:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;font:14px/1.5 system-ui,sans-serif;color:#141824}
    .box{display:flex;flex-direction:column;gap:12px;width:300px;max-height:70vh;overflow:auto;padding:0 0 16px;background:#fff;border:1px solid #d5d8e0;border-radius:14px;box-shadow:0 10px 30px rgb(0 0 0/20%)}
    .box>*{flex-shrink:0}
    .box>:not(.brand){margin-inline:16px}
    .pill{cursor:move;touch-action:none;display:flex;gap:4px;padding:4px;background:#0f766e;border-radius:999px;box-shadow:0 6px 18px rgb(0 0 0/25%)}
    button{border:1px solid transparent;border-radius:999px;padding:7px 14px;font:inherit;font-weight:700;cursor:pointer;background:none;color:inherit}
    button:disabled{opacity:.6;cursor:default}
    .pill button{color:#fff}
    .primary{background:#0f766e;color:#fff}
    .outline{border-color:#0f766e;color:#0f766e}
    .quiet{color:#0f766e}
    .ticks{display:flex;flex-direction:column;gap:8px}
    .tick{display:flex;gap:8px;align-items:flex-start;font-weight:400}
    .tick input{width:auto;margin-top:4px}
    .wrap{position:relative}
    .wrap.pencil input,.wrap.pencil textarea{padding-right:38px}
    svg{width:17px;height:17px;vertical-align:-3px}
    .outline svg{margin-right:6px}
    .pen{display:flex;align-items:center;justify-content:center;position:absolute;right:6px;bottom:6px;width:26px;height:26px;padding:0;background:#e6f5f2;color:#0f766e}
    .brand{cursor:move;touch-action:none;user-select:none;display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:1;padding:12px 16px;background:#0f766e;color:#fff}
    .grip{font-size:18px;opacity:.75;margin-right:-4px}
    .brand b{display:block;font-size:19px;font-weight:800;line-height:1.1}
    .brand small{display:block;font-size:11px;opacity:.9}
    .brand svg{width:34px;height:34px;flex:none}
    .brand button{margin-left:auto;align-self:flex-start;padding:2px 8px;font-size:18px;color:#fff}
    p{margin:0;color:#5d6679;overflow-wrap:anywhere}
    .hint{font-size:12px;text-align:center}
    .warn{color:#93590c}
    .saved{background:#e6f5f2;color:#0f766e;font-weight:700;border-radius:10px;padding:8px 12px}
    details{border:1px solid #e0e3ea;border-radius:10px;padding:8px 12px}
    summary{cursor:pointer;font-weight:700;color:#0f766e}
    .row{border-top:1px solid #e6e8ef;padding-top:8px;margin-top:8px}
    .name{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#5d6679;overflow-wrap:anywhere}
    .name b{color:#93590c;white-space:nowrap}
    .value{color:#141824;white-space:pre-wrap}
    .field{display:flex;flex-direction:column;gap:5px}
    .group{border-top:1px solid #e6e8ef;padding-top:8px;font-weight:800;color:#0f766e}
    label{font-weight:700;overflow-wrap:anywhere}
    .star{color:#b42318}
    input,select,textarea{box-sizing:border-box;width:100%;font:inherit;color:#141824;background:#fff;border:1px solid #cfd3dd;border-radius:8px;padding:7px 9px}
    textarea{resize:vertical}
    :focus-visible{outline:2px solid #14b8a6;outline-offset:2px}`,
  );

  const send = (step, answers) => chrome.runtime.sendMessage({ action: "form", step, answers });
  const button = (text, className, onPress) => {
    const node = make("button", text, className);
    node.type = "button";
    node.addEventListener("click", (event) => {
      if (!event.isTrusted) return; // a page cannot press it for the person
      onPress(node);
    });
    return node;
  };
  // A pencil with sparkles, the usual sign for "written by AI".
  const aiPencil = () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const draw = (d, fill) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", fill ? "currentColor" : "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", fill ? "0.5" : "1.8");
      path.setAttribute("stroke-linejoin", "round");
      svg.append(path);
    };
    draw("M3 21l1-4L15 6l3 3L7 20z");
    draw("M7 2l1.2 3.3L11.500 6.500 8.200 7.700 7 11 5.800 7.700 2.500 6.500 5.800 5.300z", true);
    draw("M18.500 13l.9 2.600 2.600.9-2.600.9-.9 2.600-.9-2.600-2.600-.9 2.600-.9z", true);
    return svg;
  };
  // The same mark and words as the header of the extension's own pages.
  const brandBar = () => {
    const SVG = "http://www.w3.org/2000/svg";
    const shape = (tag, attributes) => {
      const node = document.createElementNS(SVG, tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      return node;
    };
    const logo = shape("svg", { viewBox: "0 0 36 36", "aria-hidden": "true" });
    const line = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
    logo.append(
      shape("rect", { width: 36, height: 36, rx: 9, fill: "#0b5d57" }),
      shape("circle", {
        cx: 18,
        cy: 18,
        r: 11,
        fill: "none",
        stroke: "#fff",
        "stroke-opacity": 0.3,
        "stroke-width": 3.5,
      }),
      shape("path", { ...line, d: "M18 7a11 11 0 1 1-10.5 14", stroke: "#fbbf24", "stroke-width": 3.5 }),
      shape("path", { ...line, d: "M13 18l4 4 6-7", stroke: "#fff", "stroke-width": 3 }),
    );
    const words = make("span");
    words.append(make("b", "Parakh"), make("small", "Know your fit before you apply"));
    const bar = make("div", "", "brand");
    bar.tabIndex = 0;
    bar.title = "Drag to move, or use the arrow keys";
    const grip = make("span", "\u283f", "grip");
    grip.setAttribute("aria-hidden", "true");
    bar.append(grip, logo, words, close());
    return bar;
  };
  const press = (text, step, className) =>
    button(text, className, async () => {
      if (step === "dismiss" || step === "applied_undo") host.remove();
      const reply = await send(step);
      if (reply && !reply.ok) showFillPanel({ mode: "error", note: reply.error });
    });
  const close = () => {
    const node = press("\u00d7", "dismiss");
    node.setAttribute("aria-label", "Remove the Parakh button");
    return node;
  };

  const boxes = new Map(); // question id to its input and the line under it
  const status = make("p", state.note ?? "", "warn hint");
  status.setAttribute("role", "status");

  // Asks for drafts and puts them in the boxes. Nothing reaches the page yet.
  async function draft(questions, pressed) {
    pressed.disabled = true;
    status.textContent = "";
    const reply = await send(
      "draft",
      questions.map(({ id, label: name }) => ({ id, label: name })),
    );
    pressed.disabled = false;
    status.textContent = "";
    if (!reply?.ok) return void (status.textContent = reply?.error ?? NO_ANSWER);
    for (const { id, value } of reply.drafts) {
      const box = boxes.get(id);
      if (!box) continue;
      box.input.value = value;
      box.mark.textContent = "AI draft, change anything";
    }
  }

  // What is typed here and not yet saved survives a redraw.
  const asTyped = (questions) => questions.map((question) => ({ ...question, value: boxes.get(question.id).value() }));

  // Another entry for a block. One that had it takes this block's in return.
  async function swap(block, chosen, select) {
    const other = state.blocks.find((one) => one !== block && one.choices && one.title === chosen);
    const pick = ({ id, label, title }, value) => ({ id, label, from: title, value });
    const picks = [pick(block, chosen), ...(other ? [pick(other, block.title)] : [])];
    select.disabled = true;
    const reply = await send("swap", picks);
    select.disabled = false;
    if (!reply?.ok) return void (status.textContent = reply?.error ?? NO_ANSWER);
    const swapped = (item) => picks.some(({ id }) => id === item.block);
    showFillPanel({
      ...state,
      values: [...state.values.filter((value) => !swapped(value)), ...reply.values],
      open: [...asTyped(state.open).filter((question) => !swapped(question)), ...reply.open],
      blocks: state.blocks.map((one) => ({ ...one, title: picks.find(({ id }) => id === one.id)?.value ?? one.title })),
      saved: reply.missed ? `${plural(reply.missed, "field")} did not change, so check the form.` : "",
    });
  }

  function picker(block) {
    const wrap = make("div", "", "field");
    const name = make("label", block.pick);
    const input = make("select");
    input.id = name.htmlFor = `pick-${block.id}`;
    for (const choice of block.choices) {
      const option = make("option", choice);
      option.value = choice;
      input.append(option);
    }
    input.value = block.title;
    input.addEventListener("change", (event) => {
      if (event.isTrusted) swap(block, input.value, input);
    });
    wrap.append(name, input);
    return wrap;
  }

  // Boxes under one college or job sit together under its name.
  function blockParts(open) {
    return (state.blocks ?? []).flatMap((block) => {
      const own = open.filter((question) => question.block === block.id);
      if (own.length === 0 && !block.choices) return [];
      const rows = own.map((question) => (question.type === "checkbox" ? agreement(question) : field(question)));
      return [make("p", block.title, "group"), ...(block.choices ? [picker(block)] : []), ...rows];
    });
  }

  async function fillAgain() {
    const reply = await send("fill");
    if (reply && !reply.ok) showFillPanel({ mode: "error", note: reply.error });
  }

  // Both buttons: what was typed here goes into the page and is kept, then the
  // page is filled again, since what was saved may answer more of it.
  async function apply(pressed, saveOnly) {
    const answers = (state.open ?? [])
      .map(({ id, label }) => ({ id, label, value: boxes.get(id).value() }))
      .filter((answer) => answer.value);
    host.carry = { values: state.values ?? [], blocks: state.blocks ?? [] };
    if (answers.length === 0) {
      if (saveOnly) return void (status.textContent = "Type an answer first.");
      return fillAgain();
    }
    pressed.disabled = true;
    const reply = await send("save", answers);
    pressed.disabled = false;
    if (!reply?.ok) {
      // The form may have moved on, which Fill is there for.
      if (!saveOnly) return fillAgain();
      return void (status.textContent = reply?.error ?? NO_ANSWER);
    }
    const typed = answers.filter(({ id }) => reply.filled.includes(id));
    const missed = answers.length - typed.length;
    const saved = reply.saved
      ? `\u2713 ${plural(reply.saved, "answer")} saved.`
      : `\u2713 ${plural(typed.length, "field")} filled.`;
    host.carry.values = [...host.carry.values, ...typed];
    host.carry.saved = saved;
    if (!missed) return fillAgain();
    // What did not go in stays in its box, so the page is not read again yet.
    const open = asTyped(state.open.filter(({ id }) => !reply.filled.includes(id)));
    const { left: theirs, blocks } = state;
    host.carry = null;
    showFillPanel({
      mode: "done",
      values: [...state.values, ...typed],
      open,
      blocks,
      left: theirs,
      saved: `${saved} ${missed} did not fit the form, so check there.`,
    });
  }

  // Nothing is ticked until the person ticks it.
  function ticks({ id, options, value: typed = "" }, name, wrap) {
    const group = make("div", "", "ticks");
    group.setAttribute("role", "group");
    name.id = `q-${id}`;
    group.setAttribute("aria-labelledby", name.id);
    const all = options.map((option) => {
      const box = make("input");
      box.type = "checkbox";
      box.value = option;
      box.checked = typed.split("\n").includes(option);
      const row = make("label", "", "tick");
      row.append(box, option);
      group.append(row);
      return box;
    });
    const value = () =>
      all
        .filter((box) => box.checked)
        .map((box) => box.value)
        .join("\n");
    boxes.set(id, { value });
    wrap.append(name, group);
    return wrap;
  }

  // A lone box is the person's to agree to, ticked here or not at all.
  function agreement({ id, label, value: typed, required }) {
    const row = make("label", "", "tick");
    const box = make("input");
    box.type = "checkbox";
    box.checked = typed === "yes";
    const words = make("span");
    if (required) words.append(make("span", "* ", "star"));
    words.append(label.replace(/^\*\s*|\s*\*$/g, ""));
    row.append(box, words);
    boxes.set(id, { value: () => (box.checked ? "yes" : "") });
    return row;
  }

  function field(question) {
    const { id, label, type, options, required } = question;
    const wrap = make("div", "", "field");
    const name = make("label", "");
    name.htmlFor = `q-${id}`;
    if (required) {
      const star = make("span", "* ", "star");
      star.title = "Required";
      name.append(star);
    }
    // The star is already drawn, so the form's own one is left out.
    name.append(required ? label.replace(/\s*\*$/, "") : label);
    if (type === "checkboxes") return ticks(question, name, wrap);
    let input;
    if (options?.length) {
      input = make("select");
      const choice = (text, value) => {
        const node = make("option", text);
        node.value = value;
        return node;
      };
      input.append(choice("Choose one", ""), ...options.map((option) => choice(option, option)));
    } else if (type === "textarea") {
      input = make("textarea");
      input.rows = 3;
    } else {
      input = make("input");
      input.type = TYPED.includes(type) ? type : "text";
    }
    input.id = `q-${id}`;
    input.required = required;
    input.value = question.value ?? "";
    const mark = make("p", "", "warn hint");
    boxes.set(id, { input, mark, value: () => input.value.trim() });
    const holder = make("div", "", question.draft ? "wrap pencil" : "wrap");
    holder.append(input);
    if (question.draft) {
      const pen = button("", "pen", (node) => draft([question], node));
      pen.append(aiPencil());
      pen.setAttribute("aria-label", `Draft with AI: ${label}`);
      pen.title = "Draft with AI";
      holder.append(pen);
    }
    wrap.append(name, holder, mark);
    return wrap;
  }

  // Closed until asked, so the panel stays short.
  function filledList(values) {
    const list = make("details");
    const ai = values.filter((value) => value.ai).length;
    list.append(make("summary", `Filled answers (${values.length})${ai ? `, ${ai} by AI` : ""}`));
    for (const { label, value, ai: byAi } of values) {
      const name = make("div", "", "name");
      name.append(make("span", label), make("b", byAi ? "AI, check this" : ""));
      const row = make("div", "", "row");
      row.append(name, make("p", value, "value"));
      list.append(row);
    }
    return list;
  }

  function done() {
    const { values = [], open = [], left = [] } = state;
    const parts = [];
    if (values.length) parts.push(filledList(values));
    const agreements = open.filter(({ type, block }) => type === "checkbox" && block === undefined);
    const questions = open.filter(({ type }) => type !== "checkbox");
    if (questions.length) {
      parts.push(make("strong", `Not filled yet (${questions.length})`));
      const writable = questions.filter((question) => question.draft);
      if (writable.length > 0) {
        // nothing AI may write, no button
        const all = button("", "outline", (node) => draft(writable, node));
        all.append(aiPencil(), "Draft all with AI");
        parts.push(all);
      }
      parts.push(...questions.filter((question) => question.block === undefined).map(field));
    }
    parts.push(...blockParts(open));
    if (agreements.length) {
      parts.push(make("strong", `For you to agree to (${agreements.length})`));
      parts.push(...agreements.map(agreement));
    }
    if (left.length) parts.push(make("p", `Only you can do: ${left.join(", ")}`, "warn"));
    parts.push(status);
    if (open.length) {
      parts.push(button("Save", "primary", (node) => apply(node, true)));
      const remembers = "Fills the page and remembers your answers.";
      const ticksOnly = "Ticks what you picked. Parakh never ticks these on its own and never remembers them.";
      parts.push(make("p", questions.length ? remembers : ticksOnly, "hint"));
    } else {
      parts.push(make("p", "Check them, then send the form yourself."));
    }
    // A form that changes without loading a new page needs this again.
    parts.push(button("Fill this form", open.length ? "quiet" : "primary", (node) => apply(node, false)));
    return parts;
  }

  const box = make("div", "", state.mode === "button" ? "pill" : "box");
  if (state.mode === "button") {
    box.append(press("Fill this page", "fill"), close());
  } else {
    const count = state.values?.length ?? 0;
    const titles = {
      busy: "Filling this page...",
      done: `Parakh filled ${count} ${count === 1 ? "field" : "fields"}`,
      error: "Parakh could not fill this page",
      applied: "Marked as Applied",
      follow: state.title,
      closed: "This job is closed",
    };
    const title = make("strong", titles[state.mode]);
    title.setAttribute("role", "status");
    box.append(brandBar(), title);
    if (state.saved) {
      const banner = make("p", state.saved, "saved");
      banner.setAttribute("role", "status");
      box.append(banner);
    }
    if (state.mode === "done") box.append(...done());
    else if (state.note) box.append(make("p", state.note));
    if (state.mode === "follow" && !state.done) box.append(press("Fill this page", "fill", "primary"));
    if (state.mode === "applied" || state.mode === "closed") box.append(press("Undo", "applied_undo", "outline"));
    if (state.mode === "error") box.append(press("Fill this page", "fill", "primary"));
  }
  host.shadowRoot.replaceChildren(style, box);
  // A taller box than before must not leave its header off the screen.
  if (host.dataset.moved) place(host, shownAt(host));
}
