import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CITIES, canonicalPlace, placeDetail, placeLabel, suggestCities } from "../../../src/tools/cities.js";

const names = (text, chosen) => suggestCities(text, chosen).map((city) => city.name);

test("any spelling is saved as the listed name and shown with its state and country", () => {
  assert.equal(canonicalPlace(" gurgaon "), "Gurugram");
  assert.equal(canonicalPlace("Smallville "), "Smallville");
  assert.equal(placeLabel("Bangalore"), "Bengaluru, Karnataka, India");
  assert.equal(placeLabel("Singapore"), "Singapore, Singapore");
  assert.equal(placeLabel("Smallville"), "Smallville");
});

test("suggestions match the start of a name, a word or another spelling, and skip chosen ones", () => {
  assert.deepEqual(names("ban").slice(0, 2), ["Bengaluru", "Bangkok"]);
  assert.deepEqual(names("delhi"), ["New Delhi"]);
  assert.deepEqual(names("york"), ["New York"]);
  assert.deepEqual(names("ban", ["Bangalore"]), ["Bangkok", "Banff"]);
  assert.deepEqual(names(""), []);
  assert.ok(names("a").length <= 6);
  assert.match(placeDetail(suggestCities("gurg")[0]), /^Haryana, India · also Gurgaon$/);
});

// Jobs are matched on the server, so it must know the same spellings.
test("the server knows every other spelling in the list", () => {
  const places = readFileSync(new URL("../../../server/parakh/tools/places.py", import.meta.url), "utf8");
  for (const city of CITIES)
    for (const name of city.also)
      for (const spelling of [city.name, name])
        assert.ok(places.includes(`"${spelling.toLowerCase()}"`), `${spelling} is not in places.py`);
});
