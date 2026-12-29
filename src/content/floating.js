// The floating Parakh icon, and the panel it opens with Parakh's own popup in a
// frame. A classic content script: no imports. The shadow root is closed, so the
// page cannot reach the button or learn the frame's address, and its styles win
// over the page's.

(() => {
  // Reloading the extension leaves the old copy on open pages, cut off from it.
  // Only a copy that still works keeps a new one away.
  if (globalThis.parakhFloating?.()) return;
  const runtime = chrome.runtime;
  globalThis.parakhFloating = () => Boolean(runtime.id);
  for (const old of document.querySelectorAll("parakh-float")) old.remove();

  const KEY = "floatingIcon";
  const SPOT = "floatingSpot"; // local: where the person dragged the icon to
  const CLOSED = "floatingClosed"; // local: the sites and job pages it was closed on, as fingerprints
  const JOB_SITES = "floatingJobSites";
  const MOST_CLOSED = 200;
  const CORNER = { right: 16, bottom: 24 };
  const SIZE = 48;
  const BADGE = 14;
  const STEP = 16;
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  let spot = CORNER;
  let dragged = false; // the click that ends a drag does not open Parakh
  let host = null;
  let closer = null;
  let frame = null;
  let root = null;

  const STYLE = `:host{all:initial!important;position:fixed!important;z-index:2147483646!important;right:0!important;bottom:0!important;opacity:1!important;visibility:visible!important;display:block!important;transform:none!important;filter:none!important}
    [hidden]{display:none!important}
    button{all:unset;cursor:pointer;position:fixed;display:grid;place-items:center;border-radius:50%;background:#fff;box-shadow:0 4px 14px rgb(0 0 0/28%)}
    button:focus-visible{outline:3px solid #0f766e}
    .open{width:48px;height:48px;touch-action:none}
    .open img{width:34px;height:34px}
    .x{width:14px;height:14px;background:#fff;color:#0f766e;visibility:hidden;box-shadow:0 1px 4px rgb(0 0 0/28%)}
    .open:hover~.x,.open:focus-visible~.x,.x:hover,.x:focus-visible{visibility:visible}
    iframe{position:fixed;top:10px;right:10px;width:380px;height:calc(100vh - 20px);border:0;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgb(0 0 0/30%);color-scheme:normal}`;

  // The Fill box would sit on top of the panel, so it waits while the panel is
  // open. A rule on the page also covers a box that appears later.
  const hideFill = document.createElement("style");
  hideFill.textContent = "parakh-fill{display:none!important}";

  const width = () => Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth);
  const within = (value, room) => Math.min(Math.max(value, 0), Math.max(room - SIZE, 0));
  const inside = ({ right, bottom }) => ({ right: within(right, width()), bottom: within(bottom, window.innerHeight) });

  // A smaller window shows it at the edge, and keeps the place it was given.
  function place(icon) {
    const { right, bottom } = inside(spot);
    icon.style.right = `${right}px`;
    icon.style.bottom = `${bottom}px`;
    closer.style.right = `${right - 2}px`;
    closer.style.bottom = `${bottom + SIZE - BADGE + 2}px`;
  }

  // After the extension is reloaded an old page can no longer save, which is fine.
  function keep() {
    try {
      chrome.storage.local.set({ [SPOT]: spot }).catch(() => {});
    } catch {
      // Nothing to do: the icon has moved on this page all the same.
    }
  }

  // Closing it is for the whole site, except on a job site, where the next page
  // is another job. Only a fingerprint is kept, so storage holds no readable list
  // of what the person saw. An http page cannot make one, so there a close lasts
  // until the page loads again.
  async function fingerprint() {
    if (!crypto.subtle) return null;
    const sites = (await chrome.storage.local.get(JOB_SITES))[JOB_SITES] ?? [];
    const jobSite = sites.some((site) => `.${location.hostname}`.endsWith(site));
    const closedOn = jobSite ? location.href : location.origin;
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(closedOn));
    return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function rememberClosed(closed) {
    const page = await fingerprint();
    if (!page) return;
    const others = ((await chrome.storage.local.get(CLOSED))[CLOSED] ?? []).filter((one) => one !== page);
    await chrome.storage.local.set({ [CLOSED]: closed ? [...others, page].slice(-MOST_CLOSED) : others });
  }
  // After the extension is reloaded an old page can no longer save, which is fine.
  const remember = (closed) => rememberClosed(closed).catch(() => {});

  // Closed by the person, so it stays away until they open it from the toolbar.
  function closeHere() {
    show(false);
    remember(true);
  }

  const shownAt = (icon) => ({ right: parseFloat(icon.style.right), bottom: parseFloat(icon.style.bottom) });

  function moveBy(icon, from, x, y) {
    spot = inside({ right: from.right - x, bottom: from.bottom - y });
    place(icon);
  }

  function draggable(icon) {
    let start = null;
    icon.addEventListener("pointerdown", (event) => {
      if (!event.isTrusted || event.button !== 0) return;
      dragged = false;
      start = { x: event.clientX, y: event.clientY, from: shownAt(icon) };
      icon.setPointerCapture(event.pointerId);
    });
    icon.addEventListener("pointermove", (event) => {
      if (!start) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      // A shaky click is still a click.
      dragged ||= Math.hypot(x, y) > 5;
      if (dragged) moveBy(icon, start.from, x, y);
    });
    const drop = () => {
      if (start && dragged) keep();
      start = null;
    };
    icon.addEventListener("pointerup", drop);
    icon.addEventListener("pointercancel", drop);
    icon.addEventListener("keydown", (event) => {
      dragged = false;
      if (!event.isTrusted || !Object.hasOwn(ARROWS, event.key)) return;
      event.preventDefault();
      const [x, y] = ARROWS[event.key];
      moveBy(icon, shownAt(icon), x * STEP, y * STEP);
      keep();
    });
  }

  // The panel opens on whichever side the icon is nearer.
  function dock(panel) {
    const left = inside(spot).right > (width() - SIZE) / 2;
    panel.style.left = left ? "10px" : "auto";
    panel.style.right = left ? "auto" : "10px";
  }

  function button(className, label, onClick) {
    const node = document.createElement("button");
    node.className = className;
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.title = label;
    // Only a real click of the person counts.
    node.addEventListener("click", (event) => event.isTrusted && onClick());
    return node;
  }

  // A minimized panel is kept, so what was typed in it is still there. It is
  // made afresh if the page has moved on to another address since.
  let address = "";

  // Cut off, nothing here can work, so the icon leaves the page.
  const gone = () => {
    if (runtime.id) return false;
    show(false);
    return true;
  };

  function cross() {
    const ns = "http://www.w3.org/2000/svg";
    const drawing = document.createElementNS(ns, "svg");
    for (const [name, value] of Object.entries({ width: 7, height: 7, viewBox: "0 0 8 8", "aria-hidden": "true" }))
      drawing.setAttribute(name, value);
    const lines = document.createElementNS(ns, "path");
    lines.setAttribute("d", "M1 1l6 6M7 1L1 7");
    lines.setAttribute("stroke", "currentColor");
    lines.setAttribute("stroke-width", "1.8");
    lines.setAttribute("stroke-linecap", "round");
    drawing.append(lines);
    return drawing;
  }

  function showIcon() {
    if (gone()) return;
    const open = button("open", "Open Parakh", () => {
      if (!dragged) showPanel();
      dragged = false;
    });
    const logo = document.createElement("img");
    logo.src = chrome.runtime.getURL("icons/icon48.png");
    logo.alt = "";
    logo.draggable = false;
    open.append(logo);
    draggable(open);
    closer = button("x", "Close Parakh on this page", closeHere);
    closer.append(cross());
    place(open);
    hideFill.remove();
    root.append(open, closer);
  }

  function minimize() {
    if (!frame || frame.hidden) return;
    frame.hidden = true;
    showIcon();
  }

  function discard() {
    frame?.remove();
    frame = null;
  }

  function showPanel() {
    if (gone()) return;
    document.documentElement.append(hideFill);
    root.querySelector(".open")?.remove();
    closer?.remove();
    if (frame && address === location.href) {
      dock(frame);
      frame.hidden = false;
      return;
    }
    discard();
    address = location.href;
    frame = document.createElement("iframe");
    frame.src = chrome.runtime.getURL("popup/popup.html");
    frame.title = "Parakh";
    dock(frame);
    root.append(frame);
  }

  // A click in the frame never reaches the page, and one on our own buttons
  // arrives as the host, so anything else is outside.
  document.addEventListener("pointerdown", (event) => event.isTrusted && event.target !== host && minimize(), true);

  function show(on) {
    if (!on) {
      host?.remove();
      hideFill.remove();
      discard();
      host = null;
      return;
    }
    if (host) return;
    host = document.createElement("parakh-float");
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = STYLE;
    root.append(style);
    showIcon();
    document.documentElement.append(host);
  }

  // The popup cannot act on its own frame, so it asks. Close takes the icon
  // away too.
  const asked = {
    "parakh-minimize": minimize,
    "parakh-close-panel": closeHere,
    // What it showed is out of date once the page has been filled.
    "parakh-close": () => {
      discard();
      showIcon();
    },
  };
  window.addEventListener("message", (event) => {
    if (frame && event.source === frame.contentWindow && Object.hasOwn(asked, event.data)) asked[event.data]();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message?.parakh !== "open") return;
    remember(false);
    show(true);
    if (!frame || frame.hidden) showPanel();
    reply(true);
  });
  // Follow me shows it everywhere it was not closed.
  async function restore() {
    const [saved, page] = await Promise.all([chrome.storage.local.get([KEY, SPOT, CLOSED]), fingerprint()]);
    spot = saved[SPOT] ?? CORNER;
    if (saved[KEY] === true && !saved[CLOSED]?.includes(page)) show(true);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[SPOT]) {
      spot = changes[SPOT].newValue ?? CORNER;
      const icon = root?.querySelector(".open");
      if (icon) place(icon);
    }
    if (!changes[KEY]) return;
    if (changes[KEY].newValue === true) restore();
    else show(false);
  });
  window.addEventListener("resize", () => {
    const icon = root?.querySelector(".open");
    if (icon) place(icon);
  });
  restore();
})();
