import { test } from "node:test";
import assert from "node:assert/strict";
import { createPageLoader, scrollThrough } from "../../../src/ports/load-page.js";

// A box that grows as its end comes into view, as a lazy profile page does.
function box(scrollHeight, { grows = [] } = {}) {
  let top = 0;
  const node = {
    scrollHeight,
    clientHeight: 100,
    seen: 0,
    get scrollTop() {
      return top;
    },
    set scrollTop(value) {
      top = Math.max(0, Math.min(value, node.scrollHeight - node.clientHeight));
      node.seen = Math.max(node.seen, top);
      if (top + node.clientHeight >= node.scrollHeight && grows.length) node.scrollHeight += grows.shift();
    },
  };
  return node;
}

function page(root, inner = []) {
  globalThis.document = { scrollingElement: root, querySelectorAll: () => inner };
  globalThis.window = { getComputedStyle: () => ({ overflowY: "auto" }) };
}

test("scrolls until no more arrives, then puts the person back", async () => {
  const root = box(300, { grows: [200, 200] });
  root.scrollTop = 50;
  page(root);
  await scrollThrough(0);
  assert.equal(root.scrollHeight, 700);
  assert.equal(root.seen, 600);
  assert.equal(root.scrollTop, 50);
});

test("scrolls the box inside the page when that is what holds the profile", async () => {
  const root = box(100);
  const inner = box(400);
  page(root, [inner]);
  await scrollThrough(0);
  assert.equal(inner.seen, 300);
  assert.equal(inner.scrollTop, 0);
});

test("gives up on a page that never ends", async () => {
  const root = box(300, { grows: new Array(100).fill(500) });
  page(root);
  await scrollThrough(0, 5);
  assert.ok(root.seen <= 5 * 80, "five steps and no more");
});

test("asks the tab in front to scroll, and carries on if it cannot", async () => {
  const run = [];
  const chromeApi = {
    tabs: { query: async () => [{ id: 7 }] },
    scripting: { executeScript: async ({ target, func }) => run.push([target.tabId, func]) },
  };
  await createPageLoader({ chromeApi })();
  assert.deepEqual(run, [[7, scrollThrough]]);
  chromeApi.scripting.executeScript = async () => {
    throw new Error("No access");
  };
  await createPageLoader({ chromeApi })();
});
