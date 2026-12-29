// The tabs on the About page. Arrow keys move between them, as a tab list should.

const STEPS = { ArrowRight: 1, ArrowLeft: -1 };

export function createAboutTabs(list) {
  const tabs = [...list.querySelectorAll("[role=tab]")];

  function show(chosen) {
    for (const tab of tabs) {
      const on = tab === chosen;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !on;
    }
  }

  list.addEventListener("click", (event) => {
    const tab = event.target.closest("[role=tab]");
    if (tab) show(tab);
  });
  list.addEventListener("keydown", (event) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs.at((tabs.indexOf(event.target) + step) % tabs.length);
    show(next);
    next.focus();
  });
  show(tabs[0]);
}
