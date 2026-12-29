// LinkedIn draws Experience, Education and Skills only as they come into view,
// so the profile is scrolled to the end before it is read. The person's place
// on the page is put back.

// Injected into the page, so it uses nothing from outside itself.
export async function scrollThrough(pause = 400, mostSteps = 40) {
  // LinkedIn may scroll a box inside the page rather than the page itself.
  const boxes = [...document.querySelectorAll("main, div")].filter(
    (box) => /auto|scroll/.test(window.getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight,
  );
  const scroller = boxes.reduce(
    (tallest, box) => (box.scrollHeight > tallest.scrollHeight ? box : tallest),
    document.scrollingElement,
  );
  const from = scroller.scrollTop;
  let height = 0;
  for (let step = 0; step < mostSteps; step++) {
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    // Still at the end after a wait, so nothing more is coming.
    if (atEnd && scroller.scrollHeight === height) break;
    height = scroller.scrollHeight;
    scroller.scrollTop += scroller.clientHeight * 0.8;
    await new Promise((done) => setTimeout(done, pause));
  }
  scroller.scrollTop = from;
}

export function createPageLoader({ chromeApi }) {
  return async function loadPage() {
    try {
      const [tab] = await chromeApi.tabs.query({ active: true, lastFocusedWindow: true });
      await chromeApi.scripting.executeScript({ target: { tabId: tab.id }, func: scrollThrough });
    } catch {
      // What has loaded is still worth reading.
    }
  };
}
