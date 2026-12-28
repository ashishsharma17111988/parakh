// The page itself is read in tests/e2e/extract-page.spec.js. Here a stand-in
// page checks what is hidden for a check and that it is put back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPageText } from "../../../src/ports/extract-page.js";

const JOB = "You will build data pipelines in Python. ".repeat(8);

function element(words, children = []) {
  const node = {
    hidden: false,
    attributes: {},
    children,
    parentElement: null,
    nextElementSibling: null,
    get textContent() {
      return words + children.map((child) => child.textContent).join("");
    },
    get innerText() {
      return node.hidden ? "" : words + children.map((child) => child.innerText).join("");
    },
    style: {
      setProperty: () => {
        node.hidden = true;
        node.attributes.style = "display: none";
      },
    },
    getAttribute: (name) => node.attributes[name] ?? null,
    setAttribute: (name, value) => {
      node.hidden = false;
      node.attributes[name] = value;
    },
    removeAttribute: (name) => {
      node.hidden = false;
      delete node.attributes[name];
    },
    querySelector: () => null,
  };
  children.forEach((child, index) => {
    child.parentElement = node;
    child.nextElementSibling = children[index + 1] ?? null;
  });
  return node;
}

function read({ job = JOB, jobOnly = true } = {}) {
  const advert = element("Learn Kubernetes. ");
  const heading = element("Similar Jobs That You Might Be Interested In");
  const list = element("Manager, C#");
  const body = element("", [element(job), advert, element("", [heading]), list]);
  body.querySelectorAll = (selector) => (selector.startsWith("h2") ? [heading] : [advert]);
  globalThis.document = { title: "T", body, querySelector: () => null };
  globalThis.location = { href: "https://jobs.example/1" };
  const { text } = extractPageText(jobOnly);
  return { text, left: [advert, list].filter((node) => node.hidden || "style" in node.attributes) };
}

test("for a check, adverts and other openings are left out and then put back", () => {
  const { text, left } = read();
  assert.match(text, /pipelines/);
  assert.doesNotMatch(text, /Kubernetes|Similar|C#/);
  assert.deepEqual(left, []);
});

test("the whole page is kept without a check, and when too little would be left", () => {
  assert.match(read({ jobOnly: false }).text, /C#/);
  assert.match(read({ job: "Short. " }).text, /C#/);
});
