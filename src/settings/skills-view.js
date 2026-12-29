// The skills card in settings: one removable button per skill, a box to add
// more, and "Find again", which asks the model to read the profile. Each change
// is saved at once.

import { modelField } from "../tools/model-choice.js";
import { addSkills, experienceText, keepSeparate, readProfile, removeSkill } from "../tools/profile.js";
import { button, closeOnEscape, dots, el, withChildren } from "../ui/dom.js";
import { skillNames } from "../tools/skill-names.js";

export function createSkillsView({ storage, server, guard }) {
  const $ = (id) => document.getElementById(id);
  const say = (text) => ($("skills-status").textContent = text);

  let shown = null; // the skill whose other names are open

  function otherNames(skill, names) {
    const split = button(
      "Keep separate",
      guard(() => keepSeparate(storage, skill)),
    );
    return [el("strong", `${skill} also covers`), ...names.map((name) => el("p", name)), split];
  }

  function render(skills, also = {}) {
    const open = () => {
      const names = also[shown];
      $("skill-also").hidden = !names;
      $("skill-also").replaceChildren(...(names ? otherNames(shown, names) : []));
    };
    const chips = skills.map((skill) => {
      const remove = button(
        "\u00d7",
        guard(() => removeSkill(storage, skill)),
        { "aria-label": `Remove ${skill}` },
      );
      const chip = el("li", skill, { class: "chip" });
      const count = also[skill]?.length;
      if (count) {
        const toggle = () => {
          shown = shown === skill ? null : skill;
          open();
        };
        chip.append(button(`+${count}`, toggle, { class: "also", "aria-label": `Other names for ${skill}` }));
      }
      return withChildren(chip, remove);
    });
    $("skill-chips").replaceChildren(...chips);
    open();
  }

  const tidied = (merged) =>
    merged && say(`Merged ${merged} duplicate ${merged === 1 ? "name" : "names"}. Open a +number to check them.`);

  async function add() {
    const names = skillNames($("skill-new").value);
    if (names.length === 0) return;
    await addSkills(storage, names);
    $("skill-new").value = "";
  }

  async function find() {
    const profile = await readProfile(storage);
    if (!experienceText(profile)) return say("Save your resume or LinkedIn profile first.");
    const findAgain = $("skills-find");
    findAgain.disabled = true;
    findAgain.replaceChildren("Finding", dots());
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
      findAgain.disabled = false;
      findAgain.textContent = "Find again";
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

  return { render, find, tidied };
}
