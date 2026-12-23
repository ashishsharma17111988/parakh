// The one way pages build elements. Text always goes in as a text node, so page
// or model text can never become HTML.

export function el(tag, text = "", attributes = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function withChildren(node, ...children) {
  node.append(...children);
  return node;
}
