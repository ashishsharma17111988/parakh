// The floating Parakh icon, and the panel it opens with Parakh's own popup in a
// frame. A classic content script: no imports. The shadow root is closed, so the
// page cannot reach the button or learn the frame's address, and its styles win
// over the page's.

(() => {
  if (globalThis.parakhFloating) return;
  globalThis.parakhFloating = true;

  const KEY = "floatingIcon";
  let host = null;
  let frame = null;
  let root = null;

  const STYLE = `:host{all:initial!important;position:fixed!important;z-index:2147483647!important;right:0!important;bottom:0!important;opacity:1!important;visibility:visible!important;display:block!important;transform:none!important;filter:none!important}
    [hidden]{display:none!important}
    button{all:unset;cursor:pointer;position:fixed;display:grid;place-items:center;border-radius:50%;background:#fff;box-shadow:0 4px 14px rgb(0 0 0/28%)}
    button:focus-visible{outline:3px solid #0f766e}
    .open{right:16px;bottom:24px;width:48px;height:48px}
    .open img{width:34px;height:34px}
    iframe{position:fixed;top:10px;right:10px;width:380px;height:calc(100vh - 20px);border:0;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgb(0 0 0/30%);color-scheme:normal}`;

  // The Fill box would sit on top of the panel, so it waits while the panel is
  // open. A rule on the page also covers a box that appears later.
  const hideFill = document.createElement("style");
  hideFill.textContent = "parakh-fill{display:none!important}";

  // While the icon is on the page, the Fill box sits just above it.
  const liftFill = document.createElement("style");
  liftFill.textContent = "parakh-fill{bottom:84px!important}";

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

  function showIcon() {
    const open = button("open", "Open Parakh", showPanel);
    const logo = document.createElement("img");
    logo.src = chrome.runtime.getURL("icons/icon48.png");
    logo.alt = "";
    open.append(logo);
    hideFill.remove();
    root.append(open);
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
    document.documentElement.append(hideFill);
    root.querySelector(".open")?.remove();
    if (frame && address === location.href) {
      frame.hidden = false;
      return;
    }
    discard();
    address = location.href;
    frame = document.createElement("iframe");
    frame.src = chrome.runtime.getURL("popup/popup.html");
    frame.title = "Parakh";
    root.append(frame);
  }

  // A click in the frame never reaches the page, and one on our own buttons
  // arrives as the host, so anything else is outside.
  document.addEventListener("pointerdown", (event) => event.isTrusted && event.target !== host && minimize(), true);

  function show(on) {
    if (!on) {
      host?.remove();
      hideFill.remove();
      liftFill.remove();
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
    document.documentElement.append(host, liftFill);
  }

  // The popup cannot act on its own frame, so it asks. Close takes the icon
  // away too, until the toolbar icon is clicked.
  const asked = {
    "parakh-minimize": minimize,
    "parakh-close-panel": () => show(false),
    // What it showed is out of date once the page has been filled.
    "parakh-close": () => {
      discard();
      showIcon();
    },
  };
  window.addEventListener("message", (event) => {
    if (frame && event.source === frame.contentWindow && Object.hasOwn(asked, event.data)) asked[event.data]();
  });
  // The toolbar icon.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message?.parakh !== "open") return;
    show(true);
    if (!frame || frame.hidden) showPanel();
    reply(true);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) show(changes[KEY].newValue === true);
  });
  chrome.storage.local.get(KEY).then((saved) => show(saved[KEY] === true));
})();
