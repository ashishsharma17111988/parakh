// Reads and fills the fields of an application form. These functions run inside
// the web page through chrome.scripting.executeScript, so each must stay self
// contained: no imports and no outside variables. The only things clicked are
// choices being made, and nothing is submitted (ADR 0005, ADR 0024).
// Reading never returns what a field holds, except a college's name.

// Returns [{ id, label, type, options, required, filled, resume, combo }]. Each
// field is marked in the page with its id, so fillFormFields can find it again.
// combo: a dropdown the site draws itself, whose options show only once opened.
// nameBoxes: a pattern for the boxes that name a block, such as a college. Only
// for those is what they hold returned, as held, to match it on this computer.
export function readFormFields(nameBoxes) {
  // Numbers from an earlier read would send an answer to the wrong box.
  for (const old of document.querySelectorAll("[data-parakh-field]")) {
    old.removeAttribute("data-parakh-field");
    old.removeAttribute("data-parakh-says");
  }
  const MAX_FIELDS = 100;
  const MAX_TEXT = 200;
  const MAX_STATEMENT = 1000; // a consent is shown whole, so it can be agreed to
  const SKIP = new Set(["hidden", "password", "submit", "button", "reset", "image", "search"]);
  const clean = (text, most = MAX_TEXT) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, most);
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
      !own.contains(one) &&
      one !== element &&
      !(["radio", "checkbox"].includes(element.type) && one.name === element.name);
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
  // "mobilePhone.countryCode" is the page's own name for it: say it in words.
  const inWords = (name) => {
    if (!/^[a-z]+(?:(?:[A-Z]|[._])[a-z]*)+$/i.test(name)) return name;
    const words = name
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[._]+/g, " ")
      .toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  // A date split into boxes names each only "Month" or "Year". The words over the
  // pair say which date it is.
  const DATE_PART = /^(month|year)$/i;
  // Workday points the pair at a hidden "current value is MM/YYYY" too.
  const shownByIds = (ids) =>
    byIds(
      (ids ?? "")
        .split(/\s+/)
        .filter((id) => document.getElementById(id)?.getAttribute("aria-hidden") !== "true")
        .join(" "),
    );
  const namesDate = (element, part) => {
    let box = element.parentElement;
    for (let up = 0; box && up < 6; up++, box = box.parentElement) {
      const over = [
        shownByIds(box.getAttribute("aria-labelledby")),
        ...[...box.querySelectorAll("label, legend")].filter((one) => !one.control).map(labelText),
      ];
      const said = over
        .map((words) => clean(words).replace(/\s*\*$/, ""))
        .find((words) => words && !DATE_PART.test(words));
      if (said) return `${said} ${part.toLowerCase()}`;
    }
    return part;
  };
  const ownLabel = (element) => {
    const said = plainLabel(element);
    return DATE_PART.test(said) ? namesDate(element, said) : said;
  };
  const plainLabel = (element) =>
    clean(labelText(element.labels?.[0]), element.type === "checkbox" ? MAX_STATEMENT : MAX_TEXT) ||
    clean(element.getAttribute("aria-label")) ||
    clean(byIds(element.getAttribute("aria-labelledby"))) ||
    nearLabel(element) ||
    clean(element.placeholder) ||
    clean(inWords(element.name));
  const groupLabel = (radio) =>
    clean(radio.closest("fieldset")?.querySelector("legend")?.textContent) ||
    clean(byIds(radio.closest("[role='radiogroup']")?.getAttribute("aria-labelledby"))) ||
    clean(radio.closest("[role='radiogroup']")?.getAttribute("aria-label")) ||
    nearLabel(radio) ||
    clean(radio.name);

  // "Attach" says what the button does, not what the file is. The block round it does.
  const fileLabel = (element) => {
    const own = ownLabel(element);
    if (!/^(attach|upload|browse|choose|select)( a)?( file)?$/i.test(own)) return own;
    const set = element.closest("[role='group'], fieldset");
    return (
      clean(byIds(set?.getAttribute("aria-labelledby"))) ||
      clean(set?.querySelector("legend")?.textContent) ||
      clean(element.id.replace(/[_-]+/g, " ")) ||
      own
    );
  };

  // A field nobody can see may be there to collect what the person did not mean to give.
  const visible = (element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // A dropdown a site draws itself fades its box out once something is chosen.
  const fadedChoice = (element) => {
    const control = element.getAttribute("role") === "combobox" && element.closest('[class*="control"]');
    return Boolean(control) && visible(control);
  };
  // Sites often hide a radio button or tick box and draw their own round it.
  const drawnOver = (element) => {
    if (!["radio", "checkbox"].includes(element.type)) return false;
    const label = element.labels?.[0];
    return Boolean(label && visible(label)) || (element.checkVisibility() && visible(element.parentElement));
  };
  // Yes and No drawn as two buttons, often with no box behind them.
  const text = (element) => clean(element.textContent).toLowerCase();
  // While a pop-up window holds a form, only its questions are on offer.
  const form = [document, ...document.querySelectorAll("dialog:modal")].findLast(
    (place) => place === document || place.querySelector("input:not([type='hidden']), textarea, select"),
  );
  // A pop-up headed "Apply to ..." is an application, whatever this step asks.
  const applying =
    form !== document &&
    [...form.querySelectorAll("h1, h2, h3")].some((h) => /^\s*apply (to|for)\b/i.test(h.textContent));
  const yesNo = [...form.querySelectorAll("button")]
    .filter((yes) => text(yes) === "yes" && visible(yes))
    .map((yes) => ({ yes, box: yes.parentElement }))
    .filter(({ box }) => [...box.querySelectorAll("button")].map(text).join() === "yes,no");
  // NFC: a page may write an accent as a second character after the letter.
  const saysResume = (words) => /r[eé]sum[eé]|\bcv\b|curriculum/i.test(words.normalize("NFC"));
  const namesResume = (words) => saysResume(words) && !/cover/i.test(words);
  // The words a person sees round a file box, as far up as it is the only field.
  const resumeAskedRound = (element) => {
    let box = element.parentElement;
    for (let up = 0; box && up < 5; up++, box = box.parentElement) {
      if (box.querySelectorAll("input:not([type='hidden']), textarea, select").length > 1) return false;
      if (visible(box) && (saysResume(box.innerText) || /cover/i.test(box.innerText)))
        return namesResume(box.innerText);
    }
    return false;
  };
  // The name of a section holding the box, however far up, while it is the only
  // field there. Workday says "Resume/CV" only as that name, with a group of its
  // own for the upload inside.
  const resumeSection = (element) => {
    let set = element.parentElement?.closest("[role='group'][aria-labelledby], fieldset");
    while (set && set.querySelectorAll("input:not([type='hidden']), textarea, select").length <= 1) {
      const name = clean(byIds(set.getAttribute("aria-labelledby"))) || clean(set.querySelector("legend")?.textContent);
      if (saysResume(name) || /cover/i.test(name)) return namesResume(name);
      set = set.parentElement?.closest("[role='group'][aria-labelledby], fieldset");
    }
    return false;
  };
  // Sites often hide the file box itself and show their own button round it, or
  // further off, where only the words about a resume say what it is for.
  const shown = (element) =>
    visible(element) ||
    drawnOver(element) ||
    fadedChoice(element) ||
    (element.type === "file" &&
      ([element.labels?.[0], element.parentElement].some((near) => near && visible(near)) ||
        resumeAskedRound(element)));
  // A box only a program would fill, there to catch one. A person leaves it
  // empty, so it is neither filled nor listed.
  const TRAP = /\bfor robots\b|do not (enter|fill)[^.]*\bhuman\b|if you(\W?re| are) (a )?human/i;
  const isTrap = (element) => element.dataset.automationId === "beecatcher" || TRAP.test(ownLabel(element));
  const usable = (element) =>
    !SKIP.has(element.type) && !element.disabled && !element.readOnly && shown(element) && !isTrap(element);

  // Some sites empty the file box once they have the file and only show its name.
  const showsFileName = (element) => {
    let box = element.parentElement;
    for (let up = 0; box && up < 3; up++, box = box.parentElement) {
      if (box.querySelectorAll("input:not([type='hidden']), textarea, select").length > 1) return false;
      if (/[^\s.,/(]\.(pdf|docx?|rtf)\b/i.test(box.textContent)) return true;
    }
    return false;
  };
  const asksForResume = (element, label) => {
    const said = `${label} ${element.name} ${element.id}`.replace(/_/g, " ");
    if (/cover/i.test(said)) return false;
    return namesResume(said) || resumeAskedRound(element) || resumeSection(element);
  };

  // The "Please Select" line is no answer, whatever value the site gives it. It is
  // marked so that filling treats the box as empty too.
  const PROMPT =
    /^([-\u2013\u2014\s]*|[-\u2013\u2014\s]*(please\s+)?(select|choose)(\s+(one|an option|a value))?[\s.\u2026:\-\u2013\u2014]*)$/i;
  const offered = (select) => {
    const [first] = select.options;
    if (first && PROMPT.test(clean(first.textContent))) first.dataset.parakhPrompt = "";
    return [...select.options].filter((o) => o.value && o.dataset.parakhPrompt === undefined);
  };
  const holds = (element, combo) => {
    const { type } = element;
    if (type === "select-one") return offered(element).includes(element.selectedOptions[0]);
    if (type === "checkbox") return element.checked;
    if (type === "file") return element.files.length > 0 || showsFileName(element);
    return element.value !== "" || (combo && chosen(element));
  };

  // A dropdown the person has not touched holds what the site picked. Parakh
  // notes their own picks from the first time it reads the form.
  const sitePicked = (element, event = "change") => {
    if (element.dataset.parakhWatched === undefined) {
      element.dataset.parakhWatched = "";
      element.addEventListener(event, ({ isTrusted }) => isTrusted && (element.dataset.parakhChosen = ""));
    }
    return element.dataset.parakhChosen === undefined;
  };
  const presetOf = (element) =>
    element.tagName === "SELECT" && sitePicked(element) && holds(element) ? { preset: true } : {};

  const named = nameBoxes ? new RegExp(nameBoxes, "i") : null;
  const textOf = (element) => {
    if (element.tagName === "SELECT") return clean(offered(element).find((o) => o.selected)?.textContent);
    return clean(
      element.value || element.closest('[class*="control"]')?.querySelector('[class*="single-value"]')?.textContent,
    );
  };
  // The name of a block's college, so its boxes get that college's details.
  const heldName = (element, label) => named?.test(label) && { held: textOf(element) };
  const fields = [];
  const groups = new Map();
  const places = new Map(); // where each field is on the page, to list them in that order
  const add = (field, element) => {
    fields.push(field);
    places.set(field, element);
  };
  const addToGroup = (element, id, key = `${element.form?.id ?? ""} ${element.name}`, type = "radio") => {
    let group = groups.get(key);
    if (!group) {
      group = { id, label: groupLabel(element), type, options: [], required: false, filled: false };
      groups.set(key, group);
      add(group, element);
    }
    element.setAttribute("data-parakh-field", group.id);
    group.options.push(ownLabel(element));
    group.required ||= element.required;
    group.filled ||= element.checked;
  };
  // A box marked as required, with an attribute or a star, is a statement to
  // agree to by itself, not one option of a question.
  const markedMust = (element) => element.required || element.getAttribute("aria-required") === "true";
  const ownMust = (box) => markedMust(box) || (box.type === "checkbox" && ownLabel(box).startsWith("*"));
  // The same tick box in each block of a form, such as "I currently work here"
  // for each job, has the same words and other questions between.
  const repeated = (boxes) => {
    if (new Set(boxes.map(ownLabel)).size > 1) return false;
    const all = [...document.querySelectorAll("input:not([type='hidden']), textarea, select")];
    const at = boxes.map((box) => all.indexOf(box));
    return Math.max(...at) - Math.min(...at) >= boxes.length;
  };
  // Tick boxes that share a name or a fieldset ask one question. One on its own is consent.
  const tickGroup = (element) => {
    const together = (boxes) => boxes.length > 1 && ![...boxes].some(ownMust) && !repeated([...boxes]);
    if (element.name && together(document.getElementsByName(element.name))) return element.name;
    const set = element.closest("fieldset");
    return set && together(set.querySelectorAll("input[type='checkbox']")) ? set : null;
  };
  // A dropdown a site draws itself keeps what was chosen beside its box.
  const chosen = (element) =>
    Boolean(element.closest('[class*="control"]')?.querySelector('[class*="single-value"], [class*="multi-value"]'));
  // A choice's own words: what is written in the part of the page that holds it
  // and no other choice. A tick box with no value of its own reads "on".
  const wordsBeside = (choice, choices) => {
    let part = choice;
    while (part.parentElement && choices.every((one) => one === choice || !part.parentElement.contains(one)))
      part = part.parentElement;
    const value = choice.value === "on" ? "" : choice.value;
    return clean(part.textContent) || clean(choice.nextSibling?.textContent) || clean(value);
  };
  // The words written above a set of choices, where nothing marks them as its
  // question. Each choice's own words are left out.
  const textAbove = (choices) => {
    const ofOneChoice = (node, box) => {
      for (let at = node.parentElement; at !== box; at = at.parentElement)
        if (at.control?.type === choices[0].type || choices.filter((one) => at.contains(one)).length === 1) return true;
      return false;
    };
    let box = choices[0].parentElement;
    // Sites such as LinkedIn wrap each choice many times. The climb still ends at
    // the first block holding another question's box.
    for (let up = 0; box && up < 12; up++, box = box.parentElement) {
      const fieldsIn = box.querySelectorAll("input:not([type='hidden']), textarea, select");
      if ([...fieldsIn].some((one) => !choices.includes(one))) return "";
      const walker = document.createTreeWalker(box, window.NodeFilter.SHOW_TEXT);
      const words = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const above = node.compareDocumentPosition(choices[0]) & window.Node.DOCUMENT_POSITION_FOLLOWING;
        if (above && node.parentElement.checkVisibility() && !ofOneChoice(node, box)) words.push(node.textContent);
      }
      const said = clean(words.join(" "));
      if (said) return said;
    }
    return "";
  };
  // Some sites name every choice alike, with the question or with nothing. Each
  // then takes the words beside it, kept on the box so filling reads the same ones.
  function nameChoices(group) {
    const choices = [...document.querySelectorAll(`[data-parakh-field="${group.id}"]`)];
    const [first] = group.options;
    const alike = choices.length > 1 && group.options.every((option) => option === first);
    const unnamed = !group.label || group.label === clean(choices[0].name);
    if (unnamed) group.label = textAbove(choices) || (alike && first) || group.label;
    if (!alike) return;
    group.options = choices.map((choice) => {
      const said = wordsBeside(choice, choices);
      choice.setAttribute("data-parakh-says", said);
      return said;
    });
    // A choice nobody can name is never picked for the person.
    if (group.options.includes("")) Object.assign(group, { type: "buttons", options: [] });
  }
  for (const element of form.querySelectorAll("input, textarea, select")) {
    // A button pair can carry a hidden box of its own, which is not another question.
    if (!usable(element) || yesNo.some(({ box }) => box.contains(element)) || fields.length >= MAX_FIELDS) continue;
    const id = `p${fields.length}`;
    if (element.type === "radio") {
      addToGroup(element, id);
      continue;
    }
    const together = element.type === "checkbox" && tickGroup(element);
    if (together) {
      addToGroup(element, id, together, "checkboxes");
      continue;
    }
    element.setAttribute("data-parakh-field", id);
    const isSelect = element.tagName === "SELECT";
    let type = element.type;
    if (isSelect) type = "select";
    if (element.tagName === "TEXTAREA") type = "textarea";
    const file = type === "file";
    const label = file ? fileLabel(element) : ownLabel(element);
    const combo = element.tagName === "INPUT" && element.getAttribute("role") === "combobox";
    const field = {
      id,
      label,
      type,
      options: isSelect ? offered(element).map((o) => clean(o.textContent)) : [],
      required: ownMust(element),
      filled: holds(element, combo),
      ...presetOf(element),
      ...(combo && { combo }),
      ...heldName(element, label),
      ...(file && asksForResume(element, label) && { resume: true }),
    };
    add(field, element);
  }
  // A dropdown drawn as a button, showing "Select One" until something is picked.
  // Some draw it over a hidden <select>, as jQuery does.
  // One that could send a form is left alone.
  function addDropdown(button) {
    // The first of the ids is the question; the rest can be what the button shows.
    const labelledBy = button.getAttribute("aria-labelledby")?.split(" ")[0];
    const label = clean(labelText(button.labels?.[0])) || nearLabel(button) || clean(byIds(labelledBy));
    const sends = button.form && button.type !== "button";
    if (
      !label ||
      sends ||
      button.disabled ||
      button.getAttribute("aria-disabled") === "true" ||
      !visible(button) ||
      fields.length >= MAX_FIELDS
    )
      return;
    const id = `p${fields.length}`;
    button.setAttribute("data-parakh-field", id);
    const filled = !PROMPT.test(clean(button.textContent));
    const required = markedMust(button) || label.endsWith("*");
    const preset = filled && sitePicked(button, "click") && { preset: true };
    add({ id, label, type: "text", options: [], required, filled, combo: true, ...preset }, button);
  }
  function addPair({ yes, box }) {
    const label = nearLabel(yes, box);
    if (!label || fields.length >= MAX_FIELDS) return;
    const id = `p${fields.length}`;
    const buttons = [...box.querySelectorAll("button")];
    // A button that would send a form is never pressed, so it is only listed.
    const pressable = buttons.every((button) => !button.disabled && (!button.form || button.type === "button"));
    if (pressable) for (const button of buttons) button.setAttribute("data-parakh-field", id);
    const marked = "[aria-pressed='true'], [aria-checked='true'], input:checked";
    const filled =
      box.querySelector(marked) !== null ||
      buttons.some((button) => /selected|active|checked|pressed/i.test(button.className));
    const options = pressable ? ["Yes", "No"] : [];
    add({ id, label, type: pressable ? "radio" : "buttons", options, required: false, filled }, box);
  }
  groups.forEach(nameChoices);
  form.querySelectorAll(":is(button, [role='button'])[aria-haspopup='listbox']").forEach(addDropdown);
  yesNo.forEach(addPair);
  // Dropdowns drawn as buttons are read last, and a college or job is told by
  // what comes between its name and the next one.
  const later = window.Node.DOCUMENT_POSITION_FOLLOWING;
  fields.sort((a, b) => (places.get(a).compareDocumentPosition(places.get(b)) & later ? -1 : 1));
  return applying ? fields.map((field) => ({ ...field, applying })) : fields;
}

// plan: [{ id, value, file }]. A field the person already filled is left alone,
// and a choice is made only when an option reads the same as the value. A file
// ({ name, type, data }) goes only into a file box that accepts it. An item with
// read: true only opens a dropdown and returns what it offers. The value of a
// tick-all question is the ticked labels, one per line. was: what Parakh typed
// there before, the only thing it may replace, with an empty value to clear it.
// replace: a country or state the site picked itself may be changed. One that
// already reads right is left, and reported as neither filled nor failed.
export async function fillFormFields(plan) {
  // A month may be rewritten by the site, "06" as "6".
  const plain = (text) =>
    String(text ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/^0(?=\d$)/, "");
  const same = (a, b) => plain(a) === plain(b);
  const changed = (element) => {
    for (const name of ["input", "change"]) element.dispatchEvent(new Event(name, { bubbles: true }));
  };
  // Frameworks watch the value through the element's own setter.
  const setValue = (element, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value").set.call(element, value);
  };

  function attach(element, { name, type, data }) {
    const accepted = element.accept
      .toLowerCase()
      .split(",")
      .map((one) => one.trim())
      .filter(Boolean);
    const fits = (one) =>
      one === type || (one.startsWith(".") ? name.toLowerCase().endsWith(one) : type.startsWith(one.replace("*", "")));
    if (element.files.length > 0 || (accepted.length > 0 && !accepted.some(fits))) return false;
    const box = new DataTransfer();
    box.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type }));
    element.files = box.files;
    changed(element);
    return true;
  }

  const marked = (button) =>
    button.matches("[aria-pressed='true'], [aria-checked='true']") ||
    /selected|active|checked|pressed/i.test(button.className);

  function choose(elements, value, was) {
    const pair = elements[0].tagName === "BUTTON";
    const reads = (one) =>
      pair ? one.textContent : (one.dataset.parakhSays ?? one.labels?.[0]?.textContent ?? one.value);
    const choice = elements.find((one) => same(reads(one), value));
    if (!choice) return false;
    // The answer they already gave counts. A second press could take it back.
    if (pair && marked(choice)) return true;
    // One already chosen stays, unless it is the one the person is changing.
    const held = elements.find((one) => one.checked);
    if (held && !(was && same(reads(held), was))) return choice.checked;
    if (pair && (choice.disabled || (choice.form && choice.type !== "button"))) return false;
    // React and others only notice a choice that is clicked. Neither kind can submit.
    choice.click();
    return pair || choice.checked;
  }

  // The only place a tick box is clicked, and only with the person's own pick.
  function clickAll(boxes) {
    for (const box of boxes) if (!box.checked) box.click();
    return boxes.every((box) => box.checked);
  }

  // Each tick box the person picked, and no other. One already ticked means hands off.
  function tick(elements, value) {
    const reads = (box) =>
      (box.dataset.parakhSays ?? box.labels?.[0]?.textContent ?? box.value).replace(/\s+/g, " ").trim().slice(0, 200);
    const wanted = String(value).split("\n").filter(Boolean);
    const picked = elements.filter((box) => wanted.some((one) => same(reads(box), one)));
    if (wanted.length === 0 || picked.length !== wanted.length) return false;
    if (elements.some((box) => box.checked)) return elements.every((box) => box.checked === picked.includes(box));
    return clickAll(picked);
  }

  // A dropdown the site draws itself opens on a press of the mouse, and lists
  // its options a moment later.
  const pause = () => new Promise((done) => setTimeout(done, 30));
  const isOpener = (element) => element.matches(":is(button, [role='button'])[aria-haspopup='listbox']");
  const lists = () => [...document.querySelectorAll("[role='listbox'], .ui-autocomplete")];
  const namedList = (element) =>
    document.getElementById(element.getAttribute("aria-controls") || element.getAttribute("aria-owns"));
  // Some lists mark their rows as options and some are plain list items.
  const rowsOf = (list) => {
    const options = list?.querySelectorAll("[role='option']") ?? [];
    return [...(options.length ? options : (list?.querySelectorAll("li") ?? []))];
  };
  // jQuery picks the row the mouse is on, so it is moved there first.
  function pickRow(row) {
    for (const name of ["mouseover", "mousemove"])
      row.dispatchEvent(new window.MouseEvent(name, { bubbles: true, clientX: 1, clientY: 1 }));
    row.click();
  }
  // Opens or closes a dropdown drawn as a button, never one that could send a form.
  function press(opener) {
    if (!opener.form || opener.type === "button") opener.click();
  }
  // jQuery's box of this kind searches only from the arrow drawn beside it.
  const arrowOf = (element) => element.parentElement.querySelector(":scope > .ui-icon-triangle-1-s");
  function open(element, arrow) {
    if (isOpener(element)) press(element);
    else if (arrow) {
      // Focused, so that leaving the box closes its list.
      element.focus();
      press(arrow);
    }
    // Some open on the press and some on the release.
    else
      for (const name of ["mousedown", "mouseup"])
        element.dispatchEvent(new window.MouseEvent(name, { bubbles: true, button: 0 }));
  }
  async function openList(element) {
    const before = new Set(lists());
    const arrow = arrowOf(element);
    open(element, arrow);
    // The arrow asks the site for the rows, which takes longer.
    for (let look = 0; look < (arrow ? 50 : 15); look++) {
      // A button may not say which list is its own: then it is the new one.
      const list = namedList(element) ?? (isOpener(element) && lists().find((one) => !before.has(one)));
      // Rows left in a closed list are not on offer.
      const options = rowsOf(list || null).filter((row) => row.checkVisibility());
      if (options.length) return options;
      await pause();
    }
    return [];
  }
  function closeList(element, options) {
    if (isOpener(element) && options[0]?.isConnected && options[0].checkVisibility()) press(element);
    element.blur();
  }
  // Undefined when nothing opened, so it is a box to type in after all.
  async function pick(element, value) {
    const options = await openList(element);
    const option = options.find((one) => same(one.textContent, value) && !one.closest("button, a[href]"));
    if (option) pickRow(option);
    if (option) element.blur();
    else closeList(element, options);
    return options.length ? Boolean(option) : undefined;
  }

  // What the person sees in the box. A dropdown a site draws itself keeps the
  // choice beside it.
  // What a dropdown shows before anything is picked.
  const unpickedText = (text) => /^([-\s]*|(please\s+)?(select|choose)( (one|an option))?[\s.:\u2026-]*)$/i.test(text);
  function heldBy(element) {
    if (isOpener(element)) {
      const text = element.textContent.trim();
      return unpickedText(text) ? "" : text;
    }
    if (element.tagName === "SELECT") {
      const [chosen] = element.selectedOptions;
      return chosen?.value && chosen.dataset.parakhPrompt === undefined ? chosen.textContent : "";
    }
    if (element.value !== "" || element.getAttribute("role") !== "combobox") return element.value;
    return element.closest('[class*="control"]')?.querySelector('[class*="single-value"]')?.textContent ?? "";
  }

  function write(element, value) {
    if (element.tagName === "SELECT") {
      const unpicked = (o) => !o.value || o.dataset.parakhPrompt !== undefined;
      const option = [...element.options].find((o) =>
        value === "" ? unpicked(o) : o.value && same(o.textContent, value),
      );
      if (!option) return false;
      setValue(element, option.value);
    } else {
      if (element.maxLength > -1 && String(value).length > element.maxLength) return false;
      setValue(element, String(value));
      if (value !== "" && element.value === "") return false; // the field refused it, such as words in a number
    }
    changed(element);
    return true;
  }

  // Entered and left as a person does: some sites, Workday's dates among them,
  // count a value only once its box is left.
  function writeAndLeave(element, value) {
    element.focus({ preventScroll: true });
    const written = write(element, value);
    element.blur();
    return written;
  }

  // A box that suggests as it is typed in keeps only a picked suggestion. With
  // none offered, what was typed stands.
  async function typeAndPick(element, value) {
    const suggests = value !== "" && /list|both/.test(element.getAttribute("aria-autocomplete"));
    if (!suggests) return writeAndLeave(element, value);
    if (!write(element, value)) return false;
    // The list can still show what was suggested before, so a match is waited for.
    let offered = false;
    for (let look = 0; look < 50; look++) {
      await pause();
      const list = namedList(element) ?? lists().find((one) => one.checkVisibility());
      const rows = rowsOf(list).filter((row) => row.checkVisibility());
      const row = rows.find((one) => same(one.textContent, value) && !one.closest("button, a[href]"));
      if (row) {
        pickRow(row);
        return true;
      }
      offered ||= rows.length > 0;
    }
    if (offered) write(element, "");
    return !offered;
  }

  // A radio button, or one of a pair of Yes and No buttons.
  const isChoice = (element) => element.type === "radio" || (element.tagName === "BUTTON" && !isOpener(element));
  // A dropdown the site draws takes a pick, not typing. Undefined for a box to
  // type in after all.
  async function fromList(element, value) {
    if (!isOpener(element) && element.getAttribute("role") !== "combobox") return undefined;
    if (value === "") return false; // it cannot be emptied
    const picked = await pick(element, value);
    return isOpener(element) ? picked === true : picked;
  }

  // A choice the person has since made themselves is theirs again.
  const mayReplace = (element, replace) => replace && element.dataset.parakhChosen === undefined;

  async function fill(elements, { value, file, agreed, was, replace }) {
    const [element] = elements;
    if (!element || element.disabled || element.readOnly) return false;
    if (isChoice(element)) return choose(elements, value, was);
    if (element.type === "checkbox" && elements.length > 1) return tick(elements, value);
    if (element.type === "file") return Boolean(file) && attach(element, file);
    // Ticking a box is consent, so only the person's own tick does it.
    if (element.type === "checkbox") return agreed === true && clickAll([element]);
    // What is already there stays. The same answer needs no typing.
    const shown = heldBy(element);
    if (mayReplace(element, replace)) {
      return same(shown, value) ? "kept" : ((await fromList(element, value)) ?? typeAndPick(element, value));
    }
    if (shown !== "" && !(was && same(shown, was))) return same(shown, value);
    return (await fromList(element, value)) ?? typeAndPick(element, value);
  }

  const filled = [];
  const failed = [];
  const choices = {};
  for (const item of plan) {
    const { id, read } = item;
    const elements = [...document.querySelectorAll(`[data-parakh-field="${CSS.escape(id)}"]`)];
    if (read) {
      const options = elements[0] ? await openList(elements[0]) : [];
      choices[id] = options.map((one) => one.textContent.trim().slice(0, 200)).filter((text) => !unpickedText(text));
      if (elements[0]) closeList(elements[0], options);
      continue;
    }
    const done = await fill(elements, item);
    if (done !== "kept") (done ? filled : failed).push(id);
  }
  return { filled, failed, ...(Object.keys(choices).length > 0 && { choices }) };
}
