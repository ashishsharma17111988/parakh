// The skills card in settings: one removable button per skill, a box to add
// more, and "Find again", which asks the model to read the profile. Each change
// is saved at once.

import { modelField } from "../tools/model-choice.js";
import { addSkills, experienceText, readProfile, removeSkill } from "../tools/profile.js";
import { closeOnEscape, dots, el, withChildren } from "../ui/dom.js";
import { skillNames } from "../tools/skill-names.js";

export function createSkillsView({ storage, server, guard }) {
  const $ = (id) => document.getElementById(id);
  const say = (text) => ($("skills-status").textContent = text);

  function render(skills) {
    const chips = skills.map((skill) => {
      const remove = el("button", "\u00d7", { type: "button", "aria-label": `Remove ${skill}` });
      remove.addEventListener(
        "click",
        guard(() => removeSkill(storage, skill)),
      );
      return withChildren(el("li", skill, { class: "chip" }), remove);
    });
    $("skill-chips").replaceChildren(...chips);
  }

  async function add() {
    const names = skillNames($("skill-new").value);
    if (names.length === 0) return;
    await addSkills(storage, names);
    $("skill-new").value = "";
  }

  async function find() {
    const profile = await readProfile(storage);
    if (!experienceText(profile)) return say("Save your resume or LinkedIn profile first.");
    const button = $("skills-find");
    button.disabled = true;
    button.replaceChildren("Finding", dots());
    $("skills-status").replaceChildren("Finding skills with AI. A local model can take a minute", dots());
    try {
      const { skills = [] } = await server.findSkills({ profile, ...(await modelField(storage)) });
      const before = (await readProfile(storage))?.skills.length ?? 0;
      await addSkills(storage, skills);
      const added = ((await readProfile(storage))?.skills.length ?? 0) - before;
      say(added === 0 ? "No new skills found." : `${added} added with AI. Remove any that are wrong.`);
    } catch (error) {
      say(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Find again";
    }
  }

  $("skill-add").addEventListener("click", guard(add));
  // Enter adds the skill. Without this it would submit the whole profile form.
  $("skill-new").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    guard(add)();
  });
  $("skills-find").addEventListener("click", guard(find));
  closeOnEscape($("skills-find"));

  return { render, find };
}
