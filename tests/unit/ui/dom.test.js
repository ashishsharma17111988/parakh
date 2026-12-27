import { test } from "node:test";
import assert from "node:assert/strict";
import { button } from "../../../src/ui/dom.js";

test("a button does its work when pressed, and never sends a form unless asked", () => {
  globalThis.document = {
    createElement: () => {
      const node = { attributes: {}, listeners: {} };
      node.setAttribute = (name, value) => (node.attributes[name] = value);
      node.addEventListener = (type, run) => (node.listeners[type] = run);
      return node;
    },
  };
  const press = () => {};
  const made = button("Remove", press, { class: "link" });
  delete globalThis.document;
  assert.equal(made.textContent, "Remove");
  assert.deepEqual(made.attributes, { type: "button", class: "link" });
  assert.equal(made.listeners.click, press);
});
