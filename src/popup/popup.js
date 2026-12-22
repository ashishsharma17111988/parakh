// Placeholder popup for iteration 1. It proves the popup can talk to the
// service worker. The real interface comes in iteration 5, after a mockup.

function el(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

async function ping() {
  try {
    const reply = await chrome.runtime.sendMessage({ action: "ping" });
    return reply && reply.ok ? "Ready" : "The background worker did not answer.";
  } catch {
    return "The background worker did not answer.";
  }
}

async function render() {
  const app = document.getElementById("app");
  const { version } = chrome.runtime.getManifest();
  app.append(el("h1", "Parakh"), el("p", `Version ${version}`), el("p", await ping()));
}

render();
