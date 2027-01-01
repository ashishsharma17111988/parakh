// The button Parakh leaves on an application page, and what it says after
// filling. It runs inside the web page through chrome.scripting.executeScript,
// so it must stay self contained: no imports and no outside variables. All text
// goes in as text, and only a real click of the person counts.

// state: { mode: "button" | "busy" | "done" | "moved" | "error" | "applied" | "follow" | "closed", values, open, blocks, left, note }
// values: what was typed. open: [{ id, label, type, options, required, draft }]
// for the person to answer here. left: names of what only they can do.
// blocks: [{ id, label, title, choices, pick }], one per college or job on the
// form. A question names its block, and choices are offered where Parakh chose.
// saved: what Save or a swap just did, said at the top.
export function showFillPanel(given) {
  const HOST = "parakh-fill";
  const NO_ANSWER = "Parakh did not answer.";
  const UPDATED = "Parakh was updated. Reload this page to keep using it. Copy anything you typed in this box first.";
  const TYPED = ["number", "email", "tel", "url", "date", "month"];
  const ASKS_FOR_A_CITY = /\b(city|town|location)\b/i;
  // local: where the person dragged the icon to. The box comes out of the icon,
  // so it and content/floating.js share the place.
  const SPOT = "floatingSpot";
  const CORNER = { right: 16, bottom: 24 };
  const ICON = 48;
  const GAP = 12;
  const HANDLE = ".brand, .pill, .anchor";
  const STEP = 16;
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; // as the screen runs
  const LOOK_AGAIN = 800; // ms, so a page that is only redrawing has finished
  const CONTROLS = "input, select, textarea, button[aria-haspopup='listbox']";
  const drawn = (element) => element.isConnected && element.getClientRects().length > 0;
  // A site may redraw a question as a new element, so it is also known by its names.
  const known = (element) => {
    const names = [element.id, element.getAttribute("name"), element.labels?.[0]?.textContent];
    return names.some(Boolean) ? names.join("\n") : element;
  };

  const pageWidth = () => document.documentElement.clientWidth;
  const within = (value, room) => Math.min(Math.max(value, 0), Math.max(room, 0));
  const inside = ({ right, bottom }) => ({
    right: within(right, pageWidth() - ICON),
    bottom: within(bottom, window.innerHeight - ICON),
  });
  // Toward where there is room: above or below the icon, lined up with its left or right.
  const sides = ({ right, bottom }) => ({
    up: bottom + ICON / 2 <= window.innerHeight / 2,
    left: right + ICON / 2 > pageWidth() / 2,
  });

  // Puts the box, its tail and the icon where the icon's place says.
  function layout(host) {
    const root = host.root;
    const box = root.querySelector(".box, .pill");
    if (!box) return;
    const spot = inside(host.spot ?? CORNER);
    const { up, left } = host.side ?? sides(spot);
    const height = window.innerHeight;
    const room = up ? height - spot.bottom - ICON - GAP - 8 : spot.bottom - GAP - 8;
    box.style.maxHeight = `${Math.min(height * 0.7, room)}px`;
    const set = (node, edges) => {
      for (const edge of ["top", "right", "bottom", "left"]) {
        const value = edge in edges ? `${edges[edge]}px` : "auto";
        node.style.setProperty(edge, value, "important");
      }
    };
    const across = (value) => within(value, pageWidth() - box.getBoundingClientRect().width);
    const along = up ? { bottom: spot.bottom + ICON + GAP } : { top: height - spot.bottom + GAP };
    set(host, {
      ...along,
      ...(left ? { left: across(pageWidth() - spot.right - ICON) } : { right: across(spot.right) }),
    });
    const tail = root.querySelector(".tail");
    const tip = up ? { bottom: spot.bottom + ICON + GAP - 7 } : { top: height - spot.bottom + GAP - 7 };
    set(tail, { ...tip, right: spot.right + ICON / 2 - 7 });
    const anchor = root.querySelector(".anchor");
    if (anchor) set(anchor, { right: spot.right, bottom: spot.bottom });
  }

  // After the extension is reloaded an old page can no longer read or save.
  const local = async (work) => {
    try {
      return await work(chrome.storage.local);
    } catch {
      return undefined;
    }
  };
  const keep = (spot) => local((store) => store.set({ [SPOT]: spot }));

  // Many forms show their next step without loading a page. Once none of the
  // questions the box was filled from is on show, its list is about a step gone by.
  function watchForNextStep(host, mode) {
    host.watch?.disconnect();
    clearTimeout(host.looking);
    host.looking = null;
    if (mode !== "done") return;
    const asked = [...document.querySelectorAll("[data-parakh-field]")].filter(drawn);
    if (asked.length === 0) return;
    const names = new Set(asked.map(known));
    const look = () => {
      host.looking = null;
      if (!host.isConnected) return host.watch.disconnect();
      const redrawn = [...document.querySelectorAll(CONTROLS)].some((one) => drawn(one) && names.has(known(one)));
      if (redrawn || asked.some(drawn)) return;
      // The page moving on is no reason to open a box the person put away.
      showFillPanel({ mode: "moved", away: host.root.querySelector(".box")?.hidden });
    };
    // Not put off by each change, or a page that never rests would never be looked at.
    host.watch = new MutationObserver(() => (host.looking ??= setTimeout(look, LOOK_AGAIN)));
    const attributeFilter = ["class", "style", "hidden", "open"];
    host.watch.observe(document.documentElement, { subtree: true, childList: true, attributeFilter });
  }

  // Dragged by its header, the small button or the icon, and by the arrow keys.
  // Box and icon move together.
  function makeMovable(host) {
    let start = null;
    let dragged = false;
    const root = host.root;
    const move = (from, x, y) => {
      host.spot = inside({ right: from.right - x, bottom: from.bottom - y });
      layout(host);
    };
    root.addEventListener("pointerdown", (event) => {
      if (!event.isTrusted || event.button !== 0 || !event.target.closest(HANDLE)) return;
      dragged = false;
      start = { x: event.clientX, y: event.clientY, from: inside(host.spot ?? CORNER) };
      host.held = true;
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
      // The box must not jump to the other side of the icon under the pointer.
      host.side ??= sides(start.from);
      move(start.from, x, y);
    });
    const drop = () => {
      if (start && dragged) {
        host.side = null;
        layout(host);
        keep(host.spot);
      }
      start = null;
      host.held = false;
      // After the click that this release may still make, so the button is there for it.
      const { waiting } = host;
      host.waiting = null;
      if (waiting) setTimeout(() => showFillPanel(waiting));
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
      move(inside(host.spot ?? CORNER), x * STEP, y * STEP);
      keep(host.spot);
    });
  }

  // One whose inside is out of reach was left by an earlier run of the extension.
  function boxOnPage() {
    const found = document.querySelector(HOST);
    if (!found || found.root) return found;
    found.remove();
    return null;
  }

  let host = boxOnPage();
  // A notice nobody asked for never takes the place of a box already in use.
  const taken = () => given.mode === "status" && host && !host.dataset.status;
  if (taken()) return false;
  // Redrawing under a held pointer would take away what it holds and lose the drag.
  if (host?.held) {
    host.waiting = given;
    return true;
  }
  if (!host) {
    host = document.createElement(HOST);
    // Closed, so the page cannot read answers from it. Only this script's world sees host.root.
    host.root = host.attachShadow({ mode: "closed" });
    makeMovable(host);
    document.documentElement.append(host);
    const made = host;
    const movedTo = (spot) => {
      made.spot = spot;
      layout(made);
    };
    local((store) => store.get(SPOT)).then((saved) => saved?.[SPOT] && movedTo(saved[SPOT]));
    local((store) => store.onChanged.addListener((changes) => changes[SPOT] && movedTo(changes[SPOT].newValue)));
    window.addEventListener("resize", () => made.isConnected && layout(made));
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
    `:host{all:initial;position:fixed;right:16px;bottom:84px;z-index:2147483647;font:14px/1.5 system-ui,sans-serif;color:#141824}
    [hidden]{display:none!important}
    .box{display:flex;flex-direction:column;gap:12px;width:300px;overflow:auto;padding:0 0 16px;background:#fff;border:2px solid #0f766e;border-radius:14px;box-shadow:0 10px 30px rgb(0 0 0/20%)}
    .tail{position:fixed;width:14px;height:14px;background:#0f766e;transform:rotate(45deg);pointer-events:none}
    .anchor{position:fixed;touch-action:none;display:grid;place-items:center;box-sizing:border-box;width:48px;height:48px;padding:0;background:#fff;border:3px solid #0f766e;box-shadow:0 4px 14px rgb(0 0 0/28%)}
    .anchor svg{width:32px;height:32px;pointer-events:none}
    .grow{animation:grow .18s ease-out}
    @keyframes grow{from{opacity:0}}
    @media (prefers-reduced-motion:reduce){.grow{animation:none}}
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
    .places{margin:0;padding:0;list-style:none;border:1px solid #cfd3dd;border-radius:8px;overflow:hidden;box-shadow:0 6px 16px rgb(0 0 0/12%)}
    .places li{padding:7px 10px;cursor:pointer;color:#5d6679}
    .places b{color:#141824}
    .places [aria-selected=true]{background:#e6f5f2}
    .wrap.pencil input,.wrap.pencil textarea{padding-right:38px}
    svg{width:17px;height:17px;vertical-align:-3px}
    .outline svg{margin-right:6px}
    .pen{display:flex;align-items:center;justify-content:center;position:absolute;right:6px;bottom:6px;width:26px;height:26px;padding:0;background:#e6f5f2;color:#0f766e}
    .pen[hidden]{display:none}
    .back{right:38px;font-size:16px;font-weight:700}
    .wrap.drafted input{padding-right:70px}
    .wrap.drafted textarea{padding-bottom:38px}
    .brand{cursor:move;touch-action:none;user-select:none;display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:1;padding:12px 16px;background:#0f766e;color:#fff}
    .grip{font-size:18px;opacity:.75;margin-right:-4px}
    .brand b{display:block;font-size:19px;font-weight:800;line-height:1.1}
    .brand small{display:block;font-size:11px;opacity:.9}
    .brand svg{width:34px;height:34px;flex:none}
    .controls{display:flex;margin-left:auto;align-self:flex-start}
    .controls button{padding:2px 7px;font-size:18px;color:#fff}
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
    .change{display:block;margin-left:auto;padding:2px 8px;color:#0f766e}
    .field{display:flex;flex-direction:column;gap:5px}
    .group{border-top:1px solid #e6e8ef;padding-top:8px;font-weight:800;color:#0f766e}
    label{font-weight:700;overflow-wrap:anywhere}
    .star{color:#b42318}
    input,select,textarea{box-sizing:border-box;width:100%;font:inherit;color:#141824;background:#fff;border:1px solid #cfd3dd;border-radius:8px;padding:7px 9px}
    textarea{resize:vertical}
    :focus-visible{outline:2px solid #14b8a6;outline-offset:2px}`,
  );

  // A page opened before Parakh was updated can no longer reach it, and only
  // loading the page again helps.
  const ask = async (message) => {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return { ok: false, error: UPDATED };
    }
  };
  const send = (step, answers) => ask({ action: "form", step, answers });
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
  // Parakh's mark, as the extension's own pages draw it.
  const logo = () => {
    const SVG = "http://www.w3.org/2000/svg";
    const shape = (tag, attributes) => {
      const node = document.createElementNS(SVG, tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      return node;
    };
    const mark = shape("svg", { viewBox: "0 0 36 36", "aria-hidden": "true" });
    const line = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
    mark.append(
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
    return mark;
  };
  // The same mark and words as the header of the extension's own pages.
  const brandBar = () => {
    const words = make("span");
    words.append(make("b", "Parakh"), make("small", "Know your fit before you apply"));
    const bar = make("div", "", "brand");
    bar.tabIndex = 0;
    bar.title = "Drag to move, or use the arrow keys";
    const grip = make("span", "\u283f", "grip");
    grip.setAttribute("aria-hidden", "true");
    const controls = make("span", "", "controls");
    controls.append(
      control("\u2013", "Minimize", () => fold(true)),
      control("\u2922", "Open in a new tab", openInTab),
      close(),
    );
    bar.append(grip, logo(), words, controls);
    return bar;
  };
  // What was typed stays in the box when all it needs is the page loaded again.
  function tell(error) {
    if (error !== UPDATED || state.mode === "button") return showFillPanel({ mode: "error", note: error });
    sayUnder(error);
  }
  function sayUnder(text) {
    status.textContent = text;
    if (!status.isConnected) host.root.querySelector(".box").append(status);
    status.scrollIntoView({ block: "nearest" });
  }
  const press = (text, step, className) =>
    button(text, className, async () => {
      if (step === "dismiss" || step.endsWith("_undo")) host.remove();
      const reply = await send(step);
      if (reply && !reply.ok) tell(reply.error);
    });
  const named = (node, label) => {
    node.setAttribute("aria-label", label);
    node.title = label;
    return node;
  };
  const control = (text, label, onPress) => named(button(text, "", onPress), label);
  const close = () => named(press("\u00d7", "dismiss"), "Remove the Parakh button");

  // Folded to its icon, the box keeps what was typed in it.
  function fold(away, focus = away) {
    const root = host.root;
    const parts = [root.querySelector(".box, .pill"), root.querySelector(".tail")];
    const anchor = root.querySelector(".anchor");
    for (const part of parts) {
      part.hidden = away;
      part.classList.add("grow");
    }
    anchor.setAttribute("aria-expanded", String(!away));
    layout(host);
    if (focus) anchor.focus();
  }

  // The box is on a web page, which may not open one of the extension's own, so
  // the worker does.
  async function openInTab() {
    const reply = await ask({ action: "tab" });
    if (reply?.ok) return fold(true);
    sayUnder(reply?.error ?? NO_ANSWER);
  }

  const boxes = new Map(); // question id to its input and the line under it
  const status = make("p", state.note ?? "", "warn hint");
  status.setAttribute("role", "status");

  // Says where a drafted answer came from, and offers the way back.
  function showDraft(box) {
    const from = box.before ? "your resume, profile and points" : "your resume and profile";
    box.mark.textContent = `AI generated from ${from}. Edit it to match your real experience.`;
    box.back.hidden = false;
    box.input.parentElement.classList.add("drafted");
    if (box.input.rows) box.input.rows = 7;
  }

  function takeBack(box) {
    box.input.value = box.before;
    box.drafted = undefined;
    box.mark.textContent = box.was;
    box.back.hidden = true;
    box.input.parentElement.classList.remove("drafted");
    box.input.focus();
  }

  // Asks for drafts and puts them in the boxes. Nothing reaches the page yet.
  async function draft(questions, pressed) {
    pressed.disabled = true;
    status.textContent = "";
    // What the person wrote frames the answer. A draft left as it was is not theirs.
    const own = new Map(
      questions.map(({ id }) => {
        const box = boxes.get(id);
        return [id, box.value() === box.drafted ? box.before : box.value()];
      }),
    );
    const reply = await send(
      "draft",
      questions.map(({ id, label: name }) => ({ id, label: name, points: own.get(id) })),
    );
    pressed.disabled = false;
    status.textContent = "";
    if (!reply?.ok) return void (status.textContent = reply?.error ?? NO_ANSWER);
    for (const { id, value } of reply.drafts) {
      const box = boxes.get(id);
      if (!box) continue;
      box.before = own.get(id);
      box.input.value = value;
      box.drafted = box.value();
      showDraft(box);
    }
  }

  // What is typed here and not yet saved survives a redraw.
  const asTyped = (questions) =>
    questions.map((question) => {
      const { value, drafted, before } = boxes.get(question.id);
      return { ...question, value: value(), drafted, before };
    });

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
    if (reply && !reply.ok) tell(reply.error);
  }

  // Both buttons: what was typed here goes into the page and is kept, then the
  // page is filled again, since what was saved may answer more of it.
  async function apply(pressed, saveOnly) {
    const typedNow = (state.open ?? []).map((question) => ({ question, value: boxes.get(question.id).value() }));
    const answers = typedNow
      .filter(({ value }) => value)
      .map(({ question: { id, label, was }, value }) => ({ id, label, value, ...(was && { was }) }));
    // One asked again and left empty still holds what it did.
    const unchanged = typedNow
      .filter(({ question, value }) => question.was && !value)
      .map(({ question }) => ({ label: question.label, value: question.was, question }));
    host.carry = { values: [...(state.values ?? []), ...unchanged], blocks: state.blocks ?? [] };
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
    // What went in can be changed again, except a tick.
    const typed = answers
      .filter(({ id }) => reply.filled.includes(id))
      .map(({ id, label, value }) => {
        const question = state.open.find((one) => one.id === id);
        const tick = ["checkbox", "checkboxes"].includes(question.type);
        return { id, label, value, ...(!tick && { question }) };
      });
    const missed = answers.length - typed.length;
    const counted = reply.saved
      ? `\u2713 ${plural(reply.saved, "answer")} saved.`
      : `\u2713 ${plural(typed.length, "field")} filled.`;
    const saved = reply.same
      ? `${counted} Same question as \u201c${reply.same}\u201d, so one answer is kept, the newest.`
      : counted;
    host.carry.values = [...host.carry.values, ...typed];
    host.carry.saved = saved;
    if (!missed) return fillAgain();
    // What did not go in stays in its box, so the page is not read again yet.
    const open = asTyped(state.open.filter(({ id }) => !reply.filled.includes(id)));
    const { left: theirs, blocks } = state;
    host.carry = null;
    showFillPanel({
      mode: "done",
      values: [...state.values, ...unchanged, ...typed],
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

  // Cities offered under a box as the person types. The list is built in, so
  // what they type stays in the extension.
  function cityList(input) {
    const list = make("ul", "", "places");
    list.id = `places-${input.id}`;
    list.setAttribute("role", "listbox");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-controls", list.id);
    input.autocomplete = "off";
    let offered = [];
    let active = 0;
    const show = (cities) => {
      offered = cities;
      list.hidden = cities.length === 0;
      input.setAttribute("aria-expanded", String(!list.hidden));
      input.removeAttribute("aria-activedescendant");
      list.replaceChildren(
        ...cities.map(({ name, detail }, index) => {
          const item = make("li");
          item.id = `${list.id}-${index}`;
          item.setAttribute("role", "option");
          item.append(make("b", name), ` ${detail}`);
          // mousedown, so the box does not lose focus and close the list first.
          item.addEventListener("mousedown", (event) => {
            event.preventDefault();
            if (event.isTrusted) pick(name);
          });
          return item;
        }),
      );
      if (cities.length) mark(0);
    };
    const mark = (index) => {
      active = (index + offered.length) % offered.length;
      [...list.children].forEach((item, at) => item.setAttribute("aria-selected", String(at === active)));
      input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    };
    const pick = (name) => {
      input.value = name;
      show([]);
    };
    input.addEventListener("input", async (event) => {
      if (!event.isTrusted) return;
      const text = input.value;
      const reply = await ask({ action: "form", step: "cities", text });
      // A slow answer to earlier text, or to a box already left, is dropped.
      if (input.value === text && host.root.activeElement === input) show(reply?.cities ?? []);
    });
    input.addEventListener("blur", () => show([]));
    const keys = {
      ArrowDown: () => mark(active + 1),
      ArrowUp: () => mark(active - 1),
      Enter: () => pick(offered[active].name),
      Escape: () => show([]),
    };
    input.addEventListener("keydown", (event) => {
      if (list.hidden || !Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      // Escape would also close a pop-up the form is in.
      event.stopPropagation();
      keys[event.key]();
    });
    show([]);
    return list;
  }

  function field(question) {
    const { id, label, type, options, required } = question;
    const wrap = make("div", "", "field");
    const name = make("label", "");
    name.htmlFor = `q-${id}`;
    name.id = `l-${id}`;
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
    const was = question.was ? `Was: ${question.was}` : "";
    const mark = make("p", was, "warn hint");
    const { drafted, before } = question;
    const box = { input, mark, was, value: () => input.value.trim(), drafted, before };
    boxes.set(id, box);
    const holder = make("div", "", question.draft ? "wrap pencil" : "wrap");
    holder.append(input);
    if (question.draft) {
      const pen = button("", "pen", (node) => draft([question], node));
      pen.append(aiPencil());
      pen.setAttribute("aria-label", `Draft with AI: ${label}`);
      pen.title = "Draft with AI";
      box.back = button("\u21ba", "pen back", () => takeBack(box));
      box.back.setAttribute("aria-label", "Back to what you wrote");
      box.back.setAttribute("aria-describedby", name.id);
      box.back.title = "Back to what you wrote";
      box.back.hidden = true;
      holder.append(box.back, pen);
      if (type === "textarea")
        input.placeholder =
          "Write a few points of your own, or leave this empty and press the AI button. AI uses your resume and profile.";
    }
    const typedCity = input.type === "text" && ASKS_FOR_A_CITY.test(label);
    wrap.append(name, holder, ...(typedCity ? [cityList(input)] : []), mark);
    if (box.back && box.drafted !== undefined) showDraft(box);
    return wrap;
  }

  // Closed until asked, so the panel stays short.
  // The value goes back among the open questions, to be typed again. The page
  // keeps it until Save.
  function askAgain(item) {
    const { question, value } = item;
    showFillPanel({
      ...state,
      values: state.values.filter((one) => one !== item),
      open: [...asTyped(state.open ?? []), { ...question, was: value }],
      listOpen: true,
      focus: question.id,
    });
  }

  function filledList(values) {
    const list = make("details");
    list.open = Boolean(state.listOpen);
    const ai = values.filter((value) => value.ai).length;
    list.append(make("summary", `Filled answers (${values.length})${ai ? `, ${ai} by AI` : ""}`));
    for (const item of values) {
      const { label, value, ai: byAi, question } = item;
      const name = make("div", "", "name");
      name.append(make("span", label), make("b", byAi ? "AI, check this" : ""));
      const row = make("div", "", "row");
      row.append(name, make("p", value, "value"));
      if (question) {
        const change = button("Change", "change", () => askAgain(item));
        // Described by its question, not named by it, so the name stays the box's own.
        name.firstChild.id = `filled-${question.id}`;
        change.setAttribute("aria-describedby", name.firstChild.id);
        row.append(change);
      }
      list.append(row);
    }
    return list;
  }

  function done() {
    const { values = [], open = [], left = [] } = state;
    const parts = [];
    if (values.length) parts.push(filledList(values));
    // A box the form does not require, and whose words agree to nothing, such as
    // "I have a preferred name", is not put as a consent.
    const AGREES = /\b(agree|consent|confirm|acknowledge|certify|accept|authori[sz]e|declare|terms|privacy|policy)/i;
    const lone = open.filter(({ type, block }) => type === "checkbox" && block === undefined);
    const agreements = lone.filter(({ label, required }) => required || AGREES.test(label));
    const applies = lone.filter((box) => !agreements.includes(box));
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
    for (const [title, listed] of [
      ["Tick if it applies", applies],
      ["For you to agree to", agreements],
    ]) {
      if (listed.length) parts.push(make("strong", `${title} (${listed.length})`), ...listed.map(agreement));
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

  // A new step has none: its one line says it all.
  function heading(text) {
    if (!text) return [];
    const title = make("strong", text);
    title.setAttribute("role", "status");
    return [title];
  }

  // What goes under the title, by what the box is for.
  function below() {
    const parts = [];
    if (state.mode === "done") parts.push(...done());
    else if (state.note) parts.push(make("p", state.note));
    // A new step: the two things to do there, as the popup offers them.
    if (state.mode === "moved")
      parts.push(press("Fill this page", "fill", "primary"), press("Review this job", "review", "outline"));
    if (state.mode === "follow" && !state.done) parts.push(press("Fill this page", "fill", "primary"));
    if (state.mode === "applied" || state.mode === "closed") parts.push(press("Undo", "applied_undo", "outline"));
    if (state.undo) parts.push(press(state.undo, "status_undo", "outline"));
    if (state.mode === "error") parts.push(press("Fill this page", "fill", "primary"));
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
      status: state.title,
      closed: "This job is closed",
    };
    box.append(brandBar(), ...heading(titles[state.mode]));
    if (state.saved) {
      const banner = make("p", state.saved, "saved");
      banner.setAttribute("role", "status");
      box.append(banner);
    }
    box.append(...below());
  }
  // The icon the box comes out of, which folds it away and back. Where the
  // floating icon is on the page, the small button leaves it be, so pressing it
  // still opens Parakh. A box covers it with this one.
  function anchorParts() {
    if (state.mode === "button" && document.querySelector("parakh-float")) return [];
    const anchor = button("", "anchor", () => fold(!host.root.querySelector(".box, .pill").hidden));
    anchor.append(logo());
    anchor.setAttribute("aria-label", "Show or hide the Parakh box");
    anchor.setAttribute("aria-expanded", "true");
    return [anchor];
  }

  const tail = make("div", "", "tail");
  const parts = [style, box, tail, ...anchorParts()];
  // The box and its tail fade in as one when they appear, not on each redraw.
  const before = host.root.querySelector(".box");
  if (!before || before.hidden) for (const part of [box, tail]) part.classList.add("grow");
  host.toggleAttribute("data-status", given.mode === "status");
  host.root.replaceChildren(...parts);
  if (state.away) fold(true, false);
  layout(host);
  watchForNextStep(host, state.mode);
  boxes.get(state.focus)?.input?.focus();
}

// Takes away the notice about a job the page no longer shows. Injected, so it
// uses nothing from outside itself.
export function removeStatusNotice() {
  document.querySelector("parakh-fill[data-status]")?.remove();
}
