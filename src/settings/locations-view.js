// Preferred locations in settings: a tag per place, and a box that suggests
// cities as you type. Nothing is saved until the form is.

import { canonicalPlace, placeLabel } from "../tools/cities.js";
import { button, el, withChildren } from "../ui/dom.js";
import { createCityBox } from "./city-box.js";
import { splitList } from "./profile-form.js";

export function createLocationsView() {
  const $ = (id) => document.getElementById(id);
  const input = $("locations");
  const list = $("location-list");
  let places = [];

  function render() {
    $("location-chips").replaceChildren(
      ...places.map((place) => {
        const label = placeLabel(place);
        const drop = () => {
          places = places.filter((other) => other !== place);
          render();
          input.focus();
        };
        const remove = button("\u00d7", drop, { "aria-label": `Remove ${label}` });
        return withChildren(el("li", label, { class: "chip" }), remove);
      }),
    );
  }

  function add(names) {
    places = [...new Set([...places, ...names.map(canonicalPlace)])];
    input.value = "";
    box.close();
    render();
  }

  const box = createCityBox({
    input,
    list,
    taken: () => places,
    pick: (name) => add([name]),
    enter: () => add(splitList(input.value)),
  });

  return {
    set(text) {
      places = splitList(text);
      input.value = "";
      box.close();
      render();
    },
    // What the form saves, including a place typed but not yet entered.
    text: () => [...new Set([...places, ...splitList(input.value).map(canonicalPlace)])].join(", "),
  };
}
