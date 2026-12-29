// A box that suggests cities as you type. What to do with the one picked is the
// caller's: Preferred locations adds a tag, Your details fills the box.

import { placeDetail, suggestCities } from "../tools/cities.js";
import { el, withChildren } from "../ui/dom.js";

// `list` is an empty listbox beside `input`. `taken` names places not to offer
// again. `enter` takes what was typed when nothing is offered; without it, Enter
// is left to the form.
export function createCityBox({ input, list, pick, taken = () => [], enter }) {
  let offered = [];
  let active = 0;

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.autocomplete = "off";

  function mark(index) {
    active = (index + offered.length) % offered.length;
    [...list.children].forEach((item, at) => item.setAttribute("aria-selected", String(at === active)));
    input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
  }

  function close() {
    offered = [];
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function choose(name) {
    close();
    pick(name);
  }

  function suggest() {
    close();
    offered = suggestCities(input.value, taken());
    if (offered.length === 0) return;
    list.replaceChildren(
      ...offered.map((city, index) => {
        const item = withChildren(
          el("li", "", { role: "option", id: `${list.id}-${index}` }),
          el("span", city.name),
          el("small", placeDetail(city)),
        );
        // mousedown, so the box does not lose focus and close the list first.
        item.addEventListener("mousedown", (event) => {
          event.preventDefault();
          choose(city.name);
        });
        return item;
      }),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    mark(0);
  }

  // Each says whether it used the key.
  const keys = {
    ArrowDown: () => (offered.length ? mark(active + 1) : suggest(), true),
    ArrowUp: () => offered.length > 0 && (mark(active - 1), true),
    Escape: () => (close(), true),
    Enter: () => {
      if (offered.length) choose(offered[active].name);
      else if (enter) enter();
      else return false;
      return true;
    },
  };
  input.addEventListener("keydown", (event) => {
    // Without this, Enter on a suggestion would submit the whole form.
    if (keys[event.key]?.()) event.preventDefault();
  });
  input.addEventListener("input", suggest);
  input.addEventListener("blur", close);
  close();

  return { close };
}
