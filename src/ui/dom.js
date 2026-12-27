// The one way pages build elements. Text always goes in as a text node, so page
// or model text can never become HTML.

export function el(tag, text = "", attributes = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

// A button that does something when pressed, rather than sending a form.
export function button(text, onClick, attributes = {}) {
  const node = el("button", text, { type: "button", ...attributes });
  node.addEventListener("click", onClick);
  return node;
}

export function withChildren(node, ...children) {
  node.append(...children);
  return node;
}

// Lets Esc close the note an i button shows, without closing the popup.
export function closeOnEscape(opener) {
  opener.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    opener.blur();
  });
}

// Three dots that fade in turn, to show that something is still working.
export const dots = () =>
  withChildren(el("span", "", { class: "dots", "aria-hidden": "true" }), el("i", "."), el("i", "."), el("i", "."));
