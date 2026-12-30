// The coverage report only knows about files a unit test loads. Without this
// check, a new module with no test at all would not lower the number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { read, rel, root, walk } from "../helpers/files.js";

// Browser wiring that the end to end tests run instead. Do not add a module
// with logic in it here: move the logic to its own file and test that.
const END_TO_END_ONLY = [
  "src/background/index.js",
  "src/content/floating.js",
  "src/content/over-popups.js",
  "src/popup/job-notices.js",
  "src/popup/popup.js",
  "src/popup/quick-view.js",
  "src/popup/review-view.js",
  "src/popup/skill-tag.js",
  "src/ports/add-entry.js",
  "src/ports/fill-panel.js",
  "src/ports/form-fields.js",
  "src/ports/page-checks.js",
  "src/ports/toolbar-icon.js",
  "src/resume-page/resume.js",
  "src/resume-page/skill-card.js",
  "src/settings/about-tabs.js",
  "src/settings/answers-view.js",
  "src/settings/city-box.js",
  "src/settings/details-view.js",
  "src/settings/guide-view.js",
  "src/settings/locations-view.js",
  "src/settings/model-form.js",
  "src/settings/refine-view.js",
  "src/settings/settings.js",
  "src/settings/skills-view.js",
  "src/tools/resume-lines.js",
  "src/trace/trace-view.js",
  "src/trace/trace.js",
  "src/tracker/job-row.js",
  "src/tracker/tracker.js",
  "src/ui/brand.js",
  "src/ui/dates.js",
  "src/ui/score-ring.js",
  "src/vault/compose.js",
  "src/vault/vault-ui.js",
];

test("every module has a unit test or is listed as browser wiring", () => {
  const isScript = (file) => file.endsWith(".js");
  const unitTests = walk(join(root, "tests", "unit"), isScript)
    .map(read)
    .join("\n");
  const untested = walk(join(root, "src"), isScript)
    .map(rel)
    .filter((file) => !file.startsWith("src/vendor/") && !unitTests.includes(`/${file}"`));
  assert.deepEqual(untested.sort(), END_TO_END_ONLY, "Add a unit test, or remove a stale line from the list");
});
