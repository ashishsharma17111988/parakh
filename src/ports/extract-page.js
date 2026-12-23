// Runs inside the web page through chrome.scripting.executeScript, so it must
// stay self contained: no imports and no outside variables. It prefers the
// main content area and falls back to the whole body.

export function extractPageText() {
  const main = document.querySelector("main, article, [role='main']");
  const mainText = main ? main.innerText.trim() : "";
  const text = mainText.length >= 200 ? mainText : document.body.innerText.trim();
  return { title: document.title, url: location.href, text };
}
