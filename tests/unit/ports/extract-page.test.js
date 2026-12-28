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
    contains: () => false,
  };
  children.forEach((child, index) => {
    child.parentElement = node;
    child.nextElementSibling = children[index + 1] ?? null;
  });
  return node;
}

// A control of the given kind that says what it is given.
function control(words, { tagName = "BUTTON", href = null, type = "button", inForm = false, expands = true } = {}) {
  const node = element(words);
  Object.assign(node, {
    tagName,
    type,
    presses: 0,
    disabled: false,
    closest: (selector) => (selector === "form" ? (inForm ? {} : null) : node),
    contains: (other) => other === node,
    getClientRects: () => [{}],
    click() {
      node.presses++;
      if (expands) node.says = "See less";
    },
  });
  node.says = words;
  Object.defineProperty(node, "innerText", { get: () => node.says });
  if (href !== null) node.attributes.href = href;
  return node;
}

function read({ job = JOB, jobOnly = true, controls = [] } = {}) {
  const advert = element("Learn Kubernetes. ");
  const heading = element("Similar Jobs That You Might Be Interested In");
  const list = element("Manager, C#");
  const body = element("", [element(job), advert, element("", [heading]), list]);
  body.querySelectorAll = (selector) => {
    if (selector.startsWith("h2")) return [heading];
    return selector.startsWith("button") ? controls : [advert];
  };
  globalThis.document = { title: "T", body, querySelector: () => null };
  globalThis.location = { href: "https://jobs.example/1" };
  globalThis.window = { getComputedStyle: () => ({ cursor: "auto" }) };
  const left = () => [advert, list].filter((node) => node.hidden || "style" in node.attributes);
  const result = extractPageText(jobOnly);
  return jobOnly ? result.then((found) => ({ ...found, left: left() })) : result;
}

test("for a check, adverts and other openings are left out and then put back", async () => {
  const { text, left } = await read();
  assert.match(text, /pipelines/);
  assert.doesNotMatch(text, /Kubernetes|Similar|C#/);
  assert.deepEqual(left, []);
});

test("the whole page is kept without a check, and when too little would be left", async () => {
  assert.match(read({ jobOnly: false }).text, /C#/);
  assert.match((await read({ job: "Short. " })).text, /C#/);
});

test("for a check, what opens more of the job is pressed", async () => {
  const controls = [control("See more"), control("\u2026more"), control("Read full job description")];
  const { cut } = await read({ controls });
  assert.deepEqual(
    controls.map((one) => one.presses),
    [1, 1, 1],
  );
  assert.equal(cut, false);
});

test("a link or a button that sends is left alone, and the job counts as cut off", async () => {
  const controls = [
    control("Read more", { tagName: "A", href: "/jobs/2" }),
    control("Show more", { type: "submit", inForm: true }),
  ];
  const { cut } = await read({ controls });
  assert.deepEqual(
    controls.map((one) => one.presses),
    [0, 0],
  );
  assert.equal(cut, true);
});

test("a control that says something else is not pressed", async () => {
  const controls = [control("See more jobs"), control("Apply"), control("More")];
  const { cut } = await read({ controls });
  assert.deepEqual(
    controls.map((one) => one.presses),
    [0, 0, 0],
  );
  assert.equal(cut, false);
});

test("a job that was opened is not called cut off, whatever else still says more", async () => {
  const elsewhere = () => control("Read more", { tagName: "A", href: "/blog" });
  // Opened by the person or by Parakh before: the page offers to close it.
  assert.equal((await read({ controls: [control("Read Less"), elsewhere()] })).cut, false);
  // Opened now.
  assert.equal((await read({ controls: [control("Read more"), elsewhere()] })).cut, false);
});
