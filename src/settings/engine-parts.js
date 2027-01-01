// The settings page holds the wording for both engines, because where data goes
// differs (ADR 0028). The other engine's wording is taken out, not just hidden:
// showPages unhides parts.

export function keepEngineParts(root, engine) {
  for (const part of root.querySelectorAll("[data-engine]")) if (part.dataset.engine !== engine) part.remove();
}
