// Reads and fills the fields of an application form. These functions run inside
// the web page through chrome.scripting.executeScript, so each must stay self
// contained: no imports and no outside variables. Neither clicks or submits
// anything (ADR 0005), and reading never returns what a field holds.

// Returns [{ id, label, type, options, required, filled }]. Each field is
// marked in the page with its id, so fillFormFields can find it again.
export function readFormFields() {
  const MAX_FIELDS = 100;
  const MAX_TEXT = 200;
  const SKIP = new Set(["hidden", "password", "submit", "button", "reset", "image", "search"]);
  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  const byIds = (ids) =>
    (ids ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  // A label wrapped round a dropdown holds its options too. They are not the question.
  const labelText = (label) => {
    const copy = label?.cloneNode(true);
    for (const inner of copy?.querySelectorAll("select, textarea") ?? []) inner.remove();
    return copy?.textContent;
  };
  // Some sites put the question's label beside the box without linking them.
  // The box's own block is searched, and no further than one holding another question.
  const nearLabel = (element, own = element) => {
    const another = (one) =>
      !own.contains(one) && one !== element && !(element.type === "radio" && one.name === element.name);
    let box = element.parentElement;
    for (let up = 0; box && up < 5; up++, box = box.parentElement) {
      if ([...box.querySelectorAll("input:not([type='hidden']), textarea, select")].some(another)) return "";
      const label = [...box.querySelectorAll("label, legend")].find(
        (l) => !l.control || (own !== element && own.contains(l.control)),
      );
      if (label) return clean(labelText(label));
    }
    return "";
  };
  const ownLabel = (element) =>
    clean(labelText(element.labels?.[0])) ||
    clean(element.getAttribute("aria-label")) ||
    clean(byIds(element.getAttribute("aria-labelledby"))) ||
    nearLabel(element) ||
    clean(element.placeholder) ||
    clean(element.name);
  const groupLabel = (radio) =>
    clean(radio.closest("fieldset")?.querySelector("legend")?.textContent) ||
    clean(byIds(radio.closest("[role='radiogroup']")?.getAttribute("aria-labelledby"))) ||
    nearLabel(radio) ||
    clean(radio.name);

  // A field nobody can see may be there to collect what the person did not mean to give.
  const visible = (element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Sites often hide a radio button or tick box and draw their own round it.
  const drawnOver = (element) => {
    if (!["radio", "checkbox"].includes(element.type)) return false;
    const label = element.labels?.[0];
    return Boolean(label && visible(label)) || (element.checkVisibility() && visible(element.parentElement));
  };
  const shown = (element) => visible(element) || drawnOver(element);
  const usable = (element) => !SKIP.has(element.type) && !element.disabled && !element.readOnly && shown(element);

  // Yes and No drawn as two buttons. They are listed for the person, never pressed.
  const text = (element) => clean(element.textContent).toLowerCase();
  const yesNo = [...document.querySelectorAll("button")]
    .filter((yes) => text(yes) === "yes" && visible(yes))
    .map((yes) => ({ yes, box: yes.parentElement }))
    .filter(({ box }) => [...box.querySelectorAll("button")].map(text).join() === "yes,no");

  const fields = [];
  const groups = new Map(); // radio buttons of one question
  for (const element of document.querySelectorAll("input, textarea, select")) {
    // A button pair can carry a hidden box of its own, which is not another question.
    if (!usable(element) || yesNo.some(({ box }) => box.contains(element)) || fields.length >= MAX_FIELDS) continue;
    const id = `p${fields.length}`;
    if (element.type === "radio") {
      const key = `${element.form?.id ?? ""} ${element.name}`;
      let group = groups.get(key);
      if (!group) {
        group = { id, label: groupLabel(element), type: "radio", options: [], required: false, filled: false };
        groups.set(key, group);
        fields.push(group);
      }
      element.setAttribute("data-parakh-field", group.id);
      group.options.push(ownLabel(element));
      group.required ||= element.required;
      group.filled ||= element.checked;
      continue;
    }
    element.setAttribute("data-parakh-field", id);
    const isSelect = element.tagName === "SELECT";
    let type = element.type;
    if (isSelect) type = "select";
    if (element.tagName === "TEXTAREA") type = "textarea";
    fields.push({
      id,
      label: ownLabel(element),
      type,
      // An option with no value is the "Choose one" line.
      options: isSelect ? [...element.options].filter((o) => o.value).map((o) => clean(o.textContent)) : [],
      required: element.required || element.getAttribute("aria-required") === "true",
      filled: type === "checkbox" ? element.checked : element.value !== "",
    });
  }
  for (const { yes, box } of yesNo) {
    const label = nearLabel(yes, box);
    if (!label || fields.length >= MAX_FIELDS) continue;
    const picked = box.querySelector("[aria-pressed='true'], [aria-checked='true']") !== null;
    fields.push({ id: `p${fields.length}`, label, type: "buttons", options: [], required: false, filled: picked });
  }
  return fields;
}

// Is this a create-account page? Sign-in pages have one current password, so
// only a second password box, or one marked as new, counts. Values are never read.
export function asksForNewPassword() {
  const boxes = [...document.querySelectorAll("input[type='password']")].filter((box) =>
    box.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
  return boxes.length > 1 || boxes.some((box) => box.autocomplete === "new-password");
}

// plan: [{ id, value }]. A field the person already filled is left alone, and a
// choice is made only when an option reads the same as the value.
export function fillFormFields(plan) {
  const same = (a, b) => (a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === String(b).trim().toLowerCase();
  const changed = (element) => {
    for (const name of ["input", "change"]) element.dispatchEvent(new Event(name, { bubbles: true }));
  };
  // Frameworks watch the value through the element's own setter.
  const setValue = (element, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value").set.call(element, value);
  };

  function fill(elements, value) {
    const [element] = elements;
    if (!element || element.disabled || element.readOnly) return false;
    if (element.type === "radio") {
      const choice = elements.find((radio) => same(radio.labels?.[0]?.textContent ?? radio.value, value));
      if (!choice || elements.some((radio) => radio.checked)) return false;
      choice.checked = true;
      changed(choice);
      return true;
    }
    // Ticking a box is consent, and attaching a file is the person's to do.
    if (element.type === "checkbox" || element.type === "file" || element.value !== "") return false;
    if (element.tagName === "SELECT") {
      const option = [...element.options].find((o) => o.value && same(o.textContent, value));
      if (!option) return false;
      setValue(element, option.value);
    } else {
      if (element.maxLength > -1 && String(value).length > element.maxLength) return false;
      setValue(element, String(value));
      if (element.value === "") return false; // the field refused it, such as words in a number
    }
    changed(element);
    return true;
  }

  const filled = [];
  const failed = [];
  for (const { id, value } of plan) {
    const elements = [...document.querySelectorAll(`[data-parakh-field="${CSS.escape(id)}"]`)];
    (fill(elements, value) ? filled : failed).push(id);
  }
  return { filled, failed };
}

// Does this page say an application was received? A page that still has a form
// on it does not count, whatever it says.
export function showsConfirmation() {
  const boxes = [...document.querySelectorAll("input:not([type='hidden'], [type='submit']), textarea, select")];
  const shown = boxes.filter((box) => box.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  if (shown.length >= 3) return false;
  const said =
    /thank(s| you) for (applying|your application)|(your )?application (has been|was) (successfully )?(submitted|received|sent)|application (submitted|sent) successfully|we('ve| have) received your application/i;
  return said.test(document.body.innerText.slice(0, 5000));
}

// Does this page say the job takes no more applications? A page with a form on
// it does not count, whatever it says.
export function showsClosed() {
  const boxes = [...document.querySelectorAll("input:not([type='hidden'], [type='submit']), textarea, select")];
  const shown = boxes.filter((box) => box.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  if (shown.length >= 3) return false;
  const said =
    /no longer (accepting|accepts|taking) applications|(job|position|role|vacancy|posting|requisition) (is|has been) (no longer (available|open|active|accepting)|filled|closed|expired)|(job|posting) has expired|applications (for this (job|position|role) )?(are|have) (now )?closed/i;
  return said.test(document.body.innerText.slice(0, 5000));
}
