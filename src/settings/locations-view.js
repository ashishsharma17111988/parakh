// Preferred locations in settings: a tag per place, and a box that suggests
// cities as you type. Nothing is saved until the form is.

import { canonicalPlace, placeDetail, placeLabel, suggestCities } from "../tools/cities.js";
import { el, withChildren } from "../ui/dom.js";
import { splitList } from "./profile-form.js";

export function createLocationsView() {
  const $ = (id) => document.getElementById(id);
  const input = $("locations");
  const list = $("location-list");
  let places = [];
  let offered = [];
  let active = 0;

  function render() {
    $("location-chips").replaceChildren(
      ...places.map((place) => {
        const label = placeLabel(place);
        const remove = el("button", "\u00d7", { type: "button", "aria-label": `Remove ${label}` });
        remove.addEventListener("click", () => {
          places = places.filter((other) => other !== place);
          render();
          input.focus();
        });
        return withChildren(el("li", label, { class: "chip" }), remove);
      }),
    );
  }

  function add(names) {
    places = [...new Set([...places, ...names.map(canonicalPlace)])];
    input.value = "";
    suggest();
    render();
  }

  function mark(index) {
    active = (index + offered.length) % offered.length;
    [...list.children].forEach((item, at) => item.setAttribute("aria-selected", String(at === active)));
    input.setAttribute("aria-activedescendant", `location-${active}`);
  }

  function close() {
    offered = [];
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function suggest() {
    close();
    offered = suggestCities(input.value, places);
    if (offered.length === 0) return;
    list.replaceChildren(
      ...offered.map((city, index) => {
        const item = withChildren(
          el("li", "", { role: "option", id: `location-${index}` }),
          el("span", city.name),
          el("small", placeDetail(city)),
        );
        // mousedown, so the box does not lose focus and close the list first.
        item.addEventListener("mousedown", (event) => {
          event.preventDefault();
          add([city.name]);
        });
        return item;
      }),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    mark(0);
  }

  const keys = {
    ArrowDown: () => (offered.length ? mark(active + 1) : suggest()),
    ArrowUp: () => offered.length && mark(active - 1),
    Escape: close,
    // Without preventDefault, Enter would submit the whole profile form.
    Enter: () => add(offered.length ? [offered[active].name] : splitList(input.value)),
  };
  input.addEventListener("keydown", (event) => {
    if (!keys[event.key]) return;
    event.preventDefault();
    keys[event.key]();
  });
  input.addEventListener("input", suggest);
  input.addEventListener("blur", close);

  return {
    set(text) {
      places = splitList(text);
      input.value = "";
      close();
      render();
    },
    // What the form saves, including a place typed but not yet entered.
    text: () => [...new Set([...places, ...splitList(input.value).map(canonicalPlace)])].join(", "),
  };
}
