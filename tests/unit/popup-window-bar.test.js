import { test } from "node:test";
import assert from "node:assert/strict";
import { createWindowBar, viewOf } from "../../src/popup/window-bar.js";

function windowFor({ framed = false, search = "" } = {}) {
  const told = [];
  const win = { location: { search }, closed: false, close: () => (win.closed = true) };
  win.top = framed ? {} : win;
  win.parent = { postMessage: (message) => told.push(message) };
  return { win, told };
}

test("the view is told apart by the frame and the address", () => {
  assert.equal(viewOf(windowFor().win), "popup");
  assert.equal(viewOf(windowFor({ framed: true }).win), "framed");
  assert.equal(viewOf(windowFor({ search: "?tab=4" }).win), "tabbed");
});

test("after filling, each view gets out of the way", async () => {
  const shown = [];
  const chromeApi = { tabs: { update: async (id) => shown.push(id) } };
  const popup = windowFor();
  await createWindowBar({ win: popup.win, chromeApi }).done();
  assert.equal(popup.win.closed, true);
  const panel = windowFor({ framed: true });
  await createWindowBar({ win: panel.win, chromeApi }).done();
  assert.deepEqual(panel.told, ["parakh-close"]);
  await createWindowBar({ win: windowFor({ search: "?tab=4" }).win, chromeApi }).done();
  assert.deepEqual(shown, [4]);
});

test("only the panel gets window buttons, and each one asks the page or the background", async () => {
  const buttons = [];
  globalThis.document = {
    createElement: () => {
      const node = { listeners: {}, attributes: {}, children: [] };
      node.setAttribute = (name, value) => (node.attributes[name] = value);
      node.addEventListener = (type, run) => (node.listeners[type] = run);
      node.append = (...children) => node.children.push(...children);
      return node;
    },
  };
  const header = { append: (bar) => buttons.push(...bar.children) };
  const sent = [];
  const chromeApi = { runtime: { sendMessage: async (message) => sent.push(message) } };
  createWindowBar({ win: windowFor().win, chromeApi }).addTo(header);
  assert.equal(buttons.length, 0);
  const panel = windowFor({ framed: true });
  createWindowBar({ win: panel.win, chromeApi }).addTo(header);
  assert.deepEqual(
    buttons.map((button) => button.attributes["aria-label"]),
    ["Minimize", "Open in a new tab", "Close"],
  );
  for (const button of buttons) await button.listeners.click();
  assert.deepEqual(sent, [{ action: "tab" }]);
  assert.deepEqual(panel.told, ["parakh-minimize", "parakh-minimize", "parakh-close-panel"]);
  delete globalThis.document;
});
