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
    /* Half way up, clear of the Fill box in the bottom corner. */
    .open{right:16px;top:calc(50% - 24px);width:48px;height:48px}
    .open img{width:34px;height:34px}
    .close{top:16px;right:398px;width:28px;height:28px;font:18px/1 system-ui,sans-serif;color:#141824}
    iframe{position:fixed;top:10px;right:10px;width:380px;height:calc(100vh - 20px);border:0;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgb(0 0 0/30%);color-scheme:normal}`;

  // The Fill box would sit on top of the panel, so it waits while the panel is
  // open. A rule on the page also covers a box that appears later.
  const hideFill = document.createElement("style");
  hideFill.textContent = "parakh-fill{display:none!important}";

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
  let panel = [];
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
    if (!frame || panel[0].hidden) return;
    for (const node of panel) node.hidden = true;
    showIcon();
  }

  function discard() {
    for (const node of panel) node.remove();
    panel = [];
    frame = null;
  }

  function showPanel() {
    document.documentElement.append(hideFill);
    root.querySelector(".open")?.remove();
    if (frame && address === location.href) {
      for (const node of panel) node.hidden = false;
      return;
    }
    discard();
    address = location.href;
    frame = document.createElement("iframe");
    frame.src = chrome.runtime.getURL("popup/popup.html");
    frame.title = "Parakh";
    const close = button("close", "Close Parakh", minimize);
    close.textContent = "\u00d7";
    panel = [frame, close];
    root.append(...panel);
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

  // The popup cannot close its own frame, so it asks.
  window.addEventListener("message", (event) => {
    if (!frame || event.source !== frame.contentWindow || event.data !== "parakh-close") return;
    discard(); // what it showed is out of date once the page has been filled
    showIcon();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) show(changes[KEY].newValue === true);
  });
  chrome.storage.local.get(KEY).then((saved) => show(saved[KEY] === true));
})();
