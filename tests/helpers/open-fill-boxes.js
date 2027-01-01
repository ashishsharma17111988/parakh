// For a test that draws the Fill box in its own page. The box is closed to the
// page, and so to Playwright, so this opens every one drawn after it.
export async function openFillBoxes(page) {
  await page.addInitScript(() => {
    const { Element } = window;
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      return attach.call(this, { ...options, mode: "open" });
    };
  });
  await page.goto("about:blank"); // the page already open did not get it
}
