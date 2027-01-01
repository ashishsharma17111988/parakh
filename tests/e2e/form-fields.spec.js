import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pressAddEntry } from "../../src/ports/add-entry.js";
import { fillFormFields, readFormFields } from "../../src/ports/form-fields.js";
import { asksForNewPassword, showsAppliedButton, showsClosed, showsConfirmation } from "../../src/ports/page-checks.js";

const form = readFileSync(new URL("./fixtures/application-form.html", import.meta.url), "utf8");

// Notes every submit and click, so a test can say none happened.
async function open(page) {
  await page.setContent(form);
  await page.evaluate(() => {
    window.pressed = [];
    document.addEventListener("submit", (event) => (event.preventDefault(), window.pressed.push("submit")));
    document.addEventListener("click", (event) => window.pressed.push(`click ${event.target.type}`));
  });
  const fields = await page.evaluate(readFormFields);
  return { fields, id: (label) => fields.find((field) => field.label.startsWith(label)).id };
}

test("reads the questions of a form and none of what is typed in it", async ({ page }) => {
  const { fields } = await open(page);
  expect(fields.map((field) => [field.label, field.type])).toEqual([
    ["Full name", "text"],
    ["Email", "email"],
    ["Phone", "tel"],
    ["Notice period (months)", "number"],
    ["Total experience", "select"],
    ["Do you need visa sponsorship?", "radio"],
    ["Highest qualification", "text"],
    ["Why should we hire you?", "textarea"],
    ["Expected salary", "text"],
    ["Resume", "file"],
    ["I agree to the terms", "checkbox"],
  ]);
  expect(fields.find((field) => field.type === "radio").options).toEqual(["Yes", "No"]);
  expect(fields.find((field) => field.type === "select").options).toHaveLength(3);
  expect(fields.find((field) => field.type === "tel").filled).toBe(true);
  expect(JSON.stringify(fields)).not.toMatch(/98000|secret-token/);
});

test("fills what it is given and presses nothing but the chosen radio button", async ({ page }) => {
  const { id } = await open(page);
  const result = await page.evaluate(fillFormFields, [
    { id: id("Full name"), value: "Asha Rao" },
    { id: id("Notice period"), value: "2" },
    { id: id("Total experience"), value: "6 or more years" },
    { id: id("Do you need"), value: "no" },
    { id: id("Why should"), value: "I have built these services before." },
  ]);
  expect(result.failed).toEqual([]);
  await expect(page.getByLabel("Full name")).toHaveValue("Asha Rao");
  await expect(page.getByLabel("Total experience")).toHaveValue("3");
  await expect(page.getByLabel("No", { exact: true })).toBeChecked();
  expect(await page.evaluate(() => window.pressed)).toEqual(["click radio"]);
});

test("leaves alone what is the person's to do or does not fit", async ({ page }) => {
  const { id } = await open(page);
  const plan = [
    { id: id("Phone"), value: "12345" }, // already filled
    { id: id("I agree"), value: "yes" },
    { id: id("Resume"), value: "resume.pdf" },
    { id: id("Total experience"), value: "7 years" }, // no option reads like this
    { id: id("Notice period"), value: "two" },
    { id: id("Why should"), value: "x".repeat(301) },
    { id: "p99", value: "nowhere" },
  ];
  const result = await page.evaluate(fillFormFields, plan);
  expect(result).toEqual({ filled: [], failed: plan.map((item) => item.id) });
  await expect(page.getByLabel("Phone")).toHaveValue("+91 98000 00000");
  await expect(page.getByLabel("I agree")).not.toBeChecked();
});

test("tells a create-account page from a sign-in page", async ({ page }) => {
  const asks = async (html) => {
    await page.setContent(html);
    return page.evaluate(asksForNewPassword);
  };
  const box = (more = "") => `<input type="password" ${more}>`;
  expect(await asks(box())).toBe(false);
  expect(await asks(box('autocomplete="current-password"'))).toBe(false);
  expect(await asks(box() + box("hidden"))).toBe(false);
  expect(await asks(box() + box())).toBe(true);
  expect(await asks(box('autocomplete="new-password"'))).toBe(true);
});

test("tells a confirmation page from a form that mentions applying", async ({ page }) => {
  const says = async (html) => {
    await page.setContent(html);
    return page.evaluate(showsConfirmation);
  };
  expect(await says("<h1>Thank you for applying!</h1>")).toBe(true);
  expect(await says("<p>Your application has been submitted.</p>")).toBe(true);
  expect(await says("<p>Once your application is received we will write.</p>")).toBe(false);
  expect(await says("<p>Thank you for applying to Acme. Fill this in.</p><input><input><input>")).toBe(false);
  const already = "<p>You've already applied for this job.</p>";
  await page.setContent(`<h2>MGR Software dev</h2>${already}`);
  expect(await page.evaluate(showsConfirmation, "MGR Software Dev")).toBe(true);
  expect(await page.evaluate(showsConfirmation, "Data Engineer")).toBe(false); // another job's page
  expect(await says(already)).toBe(false);
});

test("tells a closed job from a page that only talks about closing", async ({ page }) => {
  const says = async (html) => {
    await page.setContent(html);
    return page.evaluate(showsClosed);
  };
  expect(await says("<p>This job is no longer accepting applications.</p>")).toBe(true);
  expect(await says("<p>No longer accepting applications</p>")).toBe(true);
  expect(await says("<p>Sorry, this position has been filled.</p>")).toBe(true);
  expect(await says("<p>Applications close on Friday.</p>")).toBe(false);
  expect(await says("<p>This role is open until filled.</p>")).toBe(false);
  expect(await says("<p>No longer accepting applications</p><input><input><input>")).toBe(false);
});

test("a box is named by the label beside it, not by its placeholder", async ({ page }) => {
  await page.setContent(`<form>
    <div><label>Location<span>*</span></label><div><div><input placeholder="Start typing..."></div></div></div>
    <div><input placeholder="Type here..."></div>
  </form>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => field.label)).toEqual(["Location*", "Type here..."]);
});

test("finds choices a site draws itself, under the question written beside them", async ({ page }) => {
  await page.setContent(`<form>
    <div><label>Are you allowed to work here?</label><div><button type="button">Yes</button><button type="button">No</button>
      <input type="checkbox" tabindex="-1" style="display:none"></div></div>
    <fieldset><label>Will you need sponsorship?</label>
      <div><span><input type="radio" id="y" name="q9" style="opacity:0"></span><label for="y">Yes, I will</label></div>
      <div><span><input type="radio" id="n" name="q9" style="opacity:0"></span><label for="n">No, I will not</label></div>
    </fieldset>
    <div><span><input type="checkbox" id="c" style="opacity:0"></span><label for="c">I consent</label></div>
    <input type="checkbox" style="display:none">
  </form>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.label, field.type, field.options])).toEqual([
    ["Are you allowed to work here?", "radio", ["Yes", "No"]],
    ["Will you need sponsorship?", "radio", ["Yes, I will", "No, I will not"]],
    ["I consent", "checkbox", []],
  ]);
});

test("puts a file only in an empty resume box that takes its type", async ({ page }) => {
  await page.setContent(`<form>
    <div><label for="a">Resume/CV</label><input id="a" type="file" accept=".pdf,.doc,.docx" style="display:none"></div>
    <div><label>Cover letter <input type="file"></label></div>
    <div><label>Photo <input type="file" accept="image/*"></label></div>
    <div><label>Upload CV <input type="file"></label><span>old-cv.pdf</span></div>
  </form>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.label, field.resume ?? false, field.filled])).toEqual([
    ["Resume/CV", true, false],
    ["Cover letter", false, false],
    ["Photo", false, false],
    ["Upload CV", true, true], // the site already shows a file there
  ]);
  const file = { name: "cv.pdf", type: "application/pdf", data: Buffer.from("%PDF").toString("base64") };
  const attach = (id) => page.evaluate(fillFormFields, [{ id, value: file.name, file }]);
  expect(await attach(fields[2].id)).toEqual({ filled: [], failed: [fields[2].id] });
  expect(await attach(fields[0].id)).toEqual({ filled: [fields[0].id], failed: [] });
  expect(await attach(fields[0].id)).toEqual({ filled: [], failed: [fields[0].id] }); // never replaced
  expect(await page.locator("#a").evaluate((box) => box.files[0].name)).toBe("cv.pdf");
});

test("names a set of choices by the words written above it", async ({ page }) => {
  await page.setContent(`
    <label>Your expected pay <input></label>
    <div><div><p>How soon you can join?</p></div>
      <div role="radiogroup">
        <div><input type="radio" id="a" name="radio-group-_r_4r_"><label for="a">0-7</label></div>
        <div><input type="radio" id="b" name="radio-group-_r_4r_"><label for="b">7-15</label></div>
      </div></div>
    <div><span>Can you work nights?</span>
      <label for="y">Yes</label><input type="radio" id="y" name="q2"><label for="n">No</label><input type="radio" id="n" name="q2"></div>
    <div role="radiogroup" aria-label="Preferred shift">
      <label><input type="radio" name="q3"> Day</label><label><input type="radio" name="q3"> Night</label></div>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.label, field.options])).toEqual([
    ["Your expected pay", []],
    ["How soon you can join?", ["0-7", "7-15"]],
    ["Can you work nights?", ["Yes", "No"]],
    ["Preferred shift", ["Day", "Night"]],
  ]);
});

test("choices each named with the question take the words beside them", async ({ page }) => {
  const choice = (words) =>
    `<div><input type="radio" name="radio-group-_r_4r_" aria-label="How soon you can join?"><span>${words}</span></div>`;
  await page.setContent(`<div><p>How soon you can join?</p>${choice("0-7")}${choice("7-15")}</div>`);
  const [field] = await page.evaluate(readFormFields);
  expect([field.label, field.options]).toEqual(["How soon you can join?", ["0-7", "7-15"]]);
  const result = await page.evaluate(fillFormFields, [{ id: field.id, value: "7-15" }]);
  expect(result.filled).toEqual([field.id]);
  await expect(page.locator("input").nth(1)).toBeChecked();
});

test("tick boxes with empty labels are named from the page, and blanks tick nothing", async ({ page }) => {
  // The shape of LinkedIn's: the label drawn as the box is empty, the words sit beside it.
  const box = (id, words) =>
    `<div><input type="checkbox" id="${id}"><label for="${id}"></label><span>${words}</span></div>`;
  await page.setContent(`<div><p>Which industry was it?</p>
    <fieldset>${box("a", "Ecommerce")}${box("b", "Edtech")}</fieldset></div>`);
  const [field] = await page.evaluate(readFormFields);
  expect([field.type, field.label, field.options]).toEqual([
    "checkboxes",
    "Which industry was it?",
    ["Ecommerce", "Edtech"],
  ]);
  expect((await page.evaluate(fillFormFields, [{ id: field.id, value: "\n" }])).failed).toEqual([field.id]);
  await expect(page.locator("input:checked")).toHaveCount(0);
  await page.evaluate(fillFormFields, [{ id: field.id, value: "Edtech" }]);
  await expect(page.locator("#b")).toBeChecked();
  await expect(page.locator("#a")).not.toBeChecked();

  await page.setContent(`<div><p>Pick some</p><fieldset>${box("c", "")}${box("d", "")}</fieldset></div>`);
  const [blank] = await page.evaluate(readFormFields);
  expect([blank.type, blank.label, blank.options]).toEqual(["buttons", "Pick some", []]);
});

// The shape Brassring gives jQuery's widgets: a button drawn over a hidden
// select, and a box that only keeps what is picked from its suggestions.
const drawn = `
  <div><label id="t-l">Willing to travel?</label><select style="display:none"></select>
    <span id="t" role="button" tabindex="0" aria-haspopup="listbox" aria-owns="t-menu" aria-required="true"
      aria-labelledby="t-l t">Choose...</span></div>
  <ul id="t-menu" role="listbox" hidden></ul>
  <div><label id="h-l">How did you hear?</label>
    <input id="h" role="combobox" aria-autocomplete="list" aria-labelledby="h-l" aria-owns="h-menu"></div>
  <ul id="h-menu" hidden></ul>
  <script>
    const [button, menu, box, hints] = ["t", "t-menu", "h", "h-menu"].map((id) => document.getElementById(id));
    const rows = (list, words, pick) => {
      list.hidden = false;
      list.replaceChildren(...words.map((word) => {
        const row = document.createElement("li");
        row.innerHTML = list === menu ? "<div role='option'></div>" : "<div></div>";
        row.firstChild.textContent = word;
        let under = false;
        row.addEventListener("mouseover", () => (under = true));
        row.addEventListener("click", () => under && (pick(word), (list.hidden = true)));
        return row;
      }));
    };
    button.addEventListener("click", () => rows(menu, ["Choose...", "No", "10%"], (w) => (button.textContent = w)));
    box.addEventListener("input", () => setTimeout(() => {
      const found = ["LinkedIn", "LinkedIn Jobs"].filter((w) => w.toLowerCase().startsWith(box.value.toLowerCase()));
      if (!box.value) hints.hidden = true;
      else rows(hints, found.length ? found : ["No results"], (w) => (box.value = w));
    }, 100));
  </script>`;

test("works a dropdown drawn over a hidden select, and a box that suggests", async ({ page }) => {
  await page.setContent(drawn);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((f) => [f.label, f.filled, f.required])).toEqual([
    ["Willing to travel?", false, true],
    ["How did you hear?", false, false],
  ]);
  const [travel, hear] = fields.map((field) => field.id);
  const { choices } = await page.evaluate(fillFormFields, [{ id: travel, read: true }]);
  expect(choices[travel]).toEqual(["No", "10%"]);

  const unknown = await page.evaluate(fillFormFields, [{ id: hear, value: "A friend" }]);
  expect(unknown.failed).toEqual([hear]);
  await expect(page.locator("#h")).toHaveValue("");
  await expect(page.locator("#h-menu")).toBeHidden();
  const known = await page.evaluate(fillFormFields, [
    { id: hear, value: "linkedin" },
    { id: travel, value: "10%" },
  ]);
  expect(known.filled).toEqual([hear, travel]);
  await expect(page.locator("#h")).toHaveValue("LinkedIn");
  await expect(page.locator("#t")).toHaveText("10%");
});

// Deltek's: a suggesting box over an empty hidden select. The choices come only
// from the arrow beside the box, a moment after it is pressed.
test("reads and picks a dropdown that only its arrow opens", async ({ page }) => {
  await page.setContent(`<form action="/sent">
    <p>How did you hear about us?</p>
    <select style="display: none"></select>
    <div class="ui-filterable"><div class="ui-input-search ui-autocomplete">
      <input role="combobox" aria-autocomplete="list" aria-label="How did you hear about us?" aria-owns="heard">
      <span class="ui-icon ui-icon-triangle-1-s"></span></div></div>
    <ul id="heard" class="ui-autocomplete" hidden></ul></form>`);
  await page.evaluate(() => {
    const [box, arrow, list] = ["input", ".ui-icon", "#heard"].map((one) => document.querySelector(one));
    arrow.addEventListener("click", () => {
      setTimeout(() => {
        list.hidden = false;
        list.innerHTML = "<li>Job board</li><li>LinkedIn</li>";
      }, 100);
    });
    list.addEventListener("click", (event) => (box.value = event.target.textContent));
    box.addEventListener("blur", () => (list.hidden = true));
  });
  const [field] = await page.evaluate(readFormFields);
  const read = await page.evaluate(fillFormFields, [{ id: field.id, read: true }]);
  expect(read.choices[field.id]).toEqual(["Job board", "LinkedIn"]);
  await expect(page.locator("#heard")).toBeHidden();
  const result = await page.evaluate(fillFormFields, [{ id: field.id, value: "LinkedIn" }]);
  expect(result.filled).toEqual([field.id]);
  await expect(page.locator("input")).toHaveValue("LinkedIn");
});

test("changes a drawn dropdown the site preselected, never one the person opened", async ({ page }) => {
  await page.setContent(drawn.replace(">Choose...</span>", ">No</span>"));
  const travel = () => page.evaluate(readFormFields).then((fields) => fields[0]);
  expect((await travel()).preset).toBe(true);
  const { filled } = await page.evaluate(fillFormFields, [{ id: (await travel()).id, value: "10%", replace: true }]);
  expect(filled).toHaveLength(1);
  await page.locator("#t").click();
  expect((await travel()).preset).toBeUndefined();
});

test("a radio button stays chosen on a page that only listens for clicks", async ({ page }) => {
  // React keeps its own copy of the answer and puts it back over a box set any other way.
  await page.setContent(`<fieldset><legend>Sponsorship?</legend>
    <label><input type="radio" name="q"> Yes</label><label><input type="radio" name="q"> No</label></fieldset>`);
  await page.evaluate(() => {
    let kept = null;
    document.addEventListener("click", (event) => (kept = event.target));
    document.addEventListener("change", (event) => (event.target.checked = event.target === kept));
  });
  const [field] = await page.evaluate(readFormFields);
  const result = await page.evaluate(fillFormFields, [{ id: field.id, value: "No" }]);
  expect(result).toEqual({ filled: [field.id], failed: [] });
  await expect(page.getByLabel("No")).toBeChecked();
});

test("presses the Yes or No button picked, and never one that would send the form", async ({ page }) => {
  await page.setContent(`
    <div><label>Allowed to work here?</label><div><button>Yes</button><button>No</button></div></div>
    <form><div><label>Willing to move?</label><div><button type="button">Yes</button><button type="button">No</button></div></div></form>
    <form id="sends"><div><label>Ready to apply?</label><div><button>Yes</button><button>No</button></div></div></form>`);
  await page.evaluate(() => {
    window.pressed = [];
    document.addEventListener("click", (event) => window.pressed.push(event.target.textContent));
    document.addEventListener("submit", (event) => {
      event.preventDefault();
      window.pressed.push("sent");
    });
  });
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.label, field.type])).toEqual([
    ["Allowed to work here?", "radio"],
    ["Willing to move?", "radio"],
    ["Ready to apply?", "buttons"],
  ]);
  const plan = fields.map((field) => ({ id: field.id, value: "No" }));
  const result = await page.evaluate(fillFormFields, plan);
  expect(result).toEqual({ filled: [fields[0].id, fields[1].id], failed: [fields[2].id] });
  expect(await page.evaluate(() => window.pressed)).toEqual(["No", "No"]);
});

test("reading again forgets the numbers from last time", async ({ page }) => {
  await page.setContent(`<label>Middle name <input id="gone"></label><label>Nickname <input id="stays"></label>`);
  await page.evaluate(readFormFields);
  await page.locator("#gone").evaluate((box) => box.closest("label").setAttribute("hidden", ""));
  const [field] = await page.evaluate(readFormFields);
  await page.evaluate(fillFormFields, [{ id: field.id, value: "Ash" }]);
  await expect(page.locator("#stays")).toHaveValue("Ash");
});

test("names a box from the page's own code in plain words", async ({ page }) => {
  await page.setContent(`<div><label>Mobile Phone</label><div>
    <select name="mobilePhone.countryCode"><option value="">Select</option><option value="91">+91</option></select>
    <input name="mobilePhone.number" aria-label="Mobile Phone"></div></div>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => field.label)).toEqual(["Mobile phone country code", "Mobile Phone"]);
});

test("a box already holding the answer counts as done, and is not typed over", async ({ page }) => {
  await page.setContent(`<label>Mobile <input value="8949099613"></label><label>City <input value="Pune"></label>`);
  const [mobile, city] = await page.evaluate(readFormFields);
  const result = await page.evaluate(fillFormFields, [
    { id: mobile.id, value: "8949099613" },
    { id: city.id, value: "Delhi" },
  ]);
  expect(result).toEqual({ filled: [mobile.id], failed: [city.id] });
  await expect(page.getByLabel("City")).toHaveValue("Pune");
});

test("finds the file box hidden behind a site's own upload button", async ({ page }) => {
  await page.setContent(`
    <section><p>Make applying easier by uploading your resume or CV.</p>
      <div><button type="button">Upload Resume</button><span style="display:none"><input id="f1" type="file"></span></div>
    </section>
    <section><p>Add a cover letter</p><button type="button">Upload</button><input type="file" style="display:none"></section>
    <section><p>Profile photo</p><div style="display:none"><input type="file"></div></section>
    <label>Name <input></label>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.type, field.resume === true])).toEqual([
    ["file", true],
    ["file", false], // the cover letter, listed for the person as before
    ["text", false],
  ]);
  const file = { name: "cv.pdf", type: "application/pdf", data: Buffer.from("%PDF").toString("base64") };
  const result = await page.evaluate(fillFormFields, [{ id: fields[0].id, value: file.name, file }]);
  expect(result.filled).toEqual([fields[0].id]);
  expect(await page.locator("#f1").evaluate((box) => box.files[0].name)).toBe("cv.pdf");
});

// The shape of a react-select dropdown: a text box whose options exist only
// while it is open, and whose choice is kept beside the box.
test("knows a résumé box however the page writes the accents", async ({ page }) => {
  await page.setContent(`
    <label>Add re\u0301sume\u0301 <input type="file"></label>
    <label>Name <input></label>`);
  const [box] = await page.evaluate(readFormFields);
  expect(box.resume).toBe(true);
});

const dropdown = `
  <label id="q">Are you legally authorized to work here?</label>
  <div class="select__control"><div class="shown"></div>
    <input role="combobox" aria-labelledby="q" aria-required="true"></div>
  <ul id="list"></ul>
  <script>
    const box = document.querySelector("input"), list = document.getElementById("list");
    box.addEventListener("mousedown", () => setTimeout(() => {
      box.setAttribute("aria-controls", "list");
      for (const text of ["Yes", "No"]) {
        const option = document.createElement("li");
        option.setAttribute("role", "option");
        option.textContent = text;
        option.onmousedown = (event) => event.preventDefault();
        option.onclick = () => {
          document.querySelector(".shown").innerHTML = '<div class="select__single-value">' + text + "</div>";
          list.replaceChildren();
        };
        list.append(option);
      }
    }, 50));
    box.addEventListener("blur", () => list.replaceChildren());
  </script>`;

test("reads what a site's own dropdown offers and picks the answer", async ({ page }) => {
  await page.setContent(dropdown);
  const [field] = await page.evaluate(readFormFields);
  expect(field).toMatchObject({ combo: true, filled: false, required: true });
  const read = await page.evaluate(fillFormFields, [{ id: field.id, read: true }]);
  expect(read.choices[field.id]).toEqual(["Yes", "No"]);
  const result = await page.evaluate(fillFormFields, [{ id: field.id, value: "yes" }]);
  expect(result.filled).toEqual([field.id]);
  await expect(page.locator(".shown")).toHaveText("Yes");
  expect((await page.evaluate(readFormFields))[0].filled).toBe(true);
});

test("asks a tick-all question as one, and ticks only what was picked", async ({ page }) => {
  await page.setContent(`<form>
    <fieldset><legend>Do any of these apply? *</legend>
      <label><input type="checkbox" name="s[]"> Lives in Syria</label>
      <label><input type="checkbox" name="s[]"> Lives in Cuba</label>
      <label><input type="checkbox" name="s[]"> None of the above</label></fieldset>
    <label><input type="checkbox" name="terms"> I agree to the terms</label></form>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map(({ type, label, options }) => [type, label, options])).toEqual([
    ["checkboxes", "Do any of these apply? *", ["Lives in Syria", "Lives in Cuba", "None of the above"]],
    ["checkbox", "I agree to the terms", []],
  ]);
  const [group, terms] = fields;
  const result = await page.evaluate(fillFormFields, [
    { id: group.id, value: "None of the above" },
    { id: terms.id, value: "I agree to the terms" },
  ]);
  expect(result.filled).toEqual([group.id]);
  await expect(page.getByLabel("None of the above")).toBeChecked();
  await expect(page.getByLabel("Lives in Cuba")).not.toBeChecked();
  await expect(page.getByLabel("I agree")).not.toBeChecked();
});

test("an answer already on the form, given again, counts as done and is not pressed again", async ({ page }) => {
  await page.setContent(`
    <fieldset><legend>Sponsorship?</legend>
      <label><input type="radio" name="s" value="y" />Yes</label>
      <label><input type="radio" name="s" value="n" checked />No</label></fieldset>
    <fieldset><legend>Which apply?</legend>
      <label><input type="checkbox" name="c" />Citizen</label>
      <label><input type="checkbox" name="c" checked />None of these</label></fieldset>
    <label for="x">Years</label><select id="x"><option value="">Choose</option><option value="2" selected>6 or more</option></select>
    <div><label>Worked here?</label><button type="button">Yes</button><button type="button" aria-pressed="true">No</button></div>
    <label id="q">Authorized?</label>
    <div class="select__control"><div class="select__single-value">Yes</div><input role="combobox" aria-labelledby="q" style="opacity: 0"></div>`);
  await page.evaluate(() => {
    window.pressed = 0;
    document.addEventListener("click", () => window.pressed++);
  });
  const fields = await page.evaluate(readFormFields);
  const answers = ["No", "None of these", "6 or more", "No", "Yes"];
  const byType = ["radio", "checkboxes", "select", "Worked", "Authorized"];
  const id = (key) => fields.find((field) => field.type === key || field.label.startsWith(key)).id;
  const plan = byType.map((key, i) => ({ id: id(key), value: answers[i] }));
  const result = await page.evaluate(fillFormFields, plan);
  expect(result.failed).toEqual([]);
  expect(await page.evaluate(() => window.pressed)).toBe(0);
  // A different answer never replaces what the person chose.
  const other = await page.evaluate(fillFormFields, [{ id: id("Authorized"), value: "No" }]);
  expect(other.failed).toEqual([id("Authorized")]);
});

test("opens a dropdown that only opens when the mouse is let go", async ({ page }) => {
  await page.setContent(dropdown.replace('addEventListener("mousedown"', 'addEventListener("mouseup"'));
  const [field] = await page.evaluate(readFormFields);
  const read = await page.evaluate(fillFormFields, [{ id: field.id, read: true }]);
  expect(read.choices[field.id]).toEqual(["Yes", "No"]);
});

test("a file button that only says Attach is named by its block", async ({ page }) => {
  await page.setContent(`
    <div role="group" aria-labelledby="h"><div id="h">Cover Letter</div>
      <label for="cover_letter">Attach</label><input type="file" id="cover_letter"></div>`);
  expect((await page.evaluate(readFormFields))[0].label).toBe("Cover Letter");
});

test("a Please Select line is not an answer, even when it has a value", async ({ page }) => {
  await page.setContent(`<label>Degree <select>
    <option value="-1">Please Select</option><option value="b">Bachelors</option></select></label>`);
  const [degree] = await page.evaluate(readFormFields);
  expect(degree).toMatchObject({ filled: false, options: ["Bachelors"] });
  const { filled } = await page.evaluate(fillFormFields, [{ id: degree.id, value: "Bachelors" }]);
  expect(filled).toEqual([degree.id]);
  await expect(page.locator("select")).toHaveValue("b");
});

test("a lone box is ticked only with the person's own agreement", async ({ page }) => {
  await page.setContent(`<label><input type="checkbox"> I consent</label>`);
  const [consent] = await page.evaluate(readFormFields);
  const fill = (more) => page.evaluate(fillFormFields, [{ id: consent.id, value: "yes", ...more }]);
  expect((await fill({})).failed).toEqual([consent.id]);
  await expect(page.locator("input")).not.toBeChecked();
  expect((await fill({ agreed: true })).filled).toEqual([consent.id]);
  await expect(page.locator("input")).toBeChecked();
});

test("replaces or empties only what Parakh itself typed", async ({ page }) => {
  await page.setContent(`<label>School <input value="MIT"></label><label>GPA <input value="my own"></label>
    <label>Degree <select><option value="">Please Select</option><option value="b" selected>BTech</option></select></label>`);
  const [school, gpa, degree] = await page.evaluate(readFormFields);
  const result = await page.evaluate(fillFormFields, [
    { id: school.id, value: "Stanford", was: "MIT" },
    { id: gpa.id, value: "", was: "8" },
    { id: degree.id, value: "", was: "BTech" },
  ]);
  expect(result).toEqual({ filled: [school.id, degree.id], failed: [gpa.id] });
  await expect(page.getByLabel("School")).toHaveValue("Stanford");
  await expect(page.getByLabel("GPA")).toHaveValue("my own");
  await expect(page.getByLabel("Degree")).toHaveValue("");
});

test("required boxes that share a name are each a statement to agree to, shown whole", async ({ page }) => {
  const long = `*I acknowledge the policy ${"and every one of its terms ".repeat(10)}end.`;
  await page.setContent(`<label><input type="checkbox" name="eeoUK">*Yes, I consent to the terms</label>
    <label><input type="checkbox" name="eeoUK">${long}</label>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map(({ type, required }) => [type, required])).toEqual([
    ["checkbox", true],
    ["checkbox", true],
  ]);
  expect(fields[1].label).toBe(long);
  const { filled } = await page.evaluate(fillFormFields, [{ id: fields[0].id, value: "yes", agreed: true }]);
  expect(filled).toEqual([fields[0].id]);
  await expect(page.locator("input").last()).not.toBeChecked();
});

test("replaces a country the site picked, but not one already right or one the person picked", async ({ page }) => {
  await page.setContent(`<label>Country <select><option>United States</option><option>India</option></select></label>`);
  const read = () => page.evaluate(readFormFields);
  const type = (value) => page.evaluate(fillFormFields, [{ id: "p0", value, replace: true }]);
  expect((await read())[0]).toMatchObject({ filled: true, preset: true });
  expect(await type("United States")).toEqual({ filled: [], failed: [] });
  expect((await type("India")).filled).toEqual(["p0"]);
  await expect(page.getByLabel("Country")).toHaveValue("India");
  // Typed, so the browser reports it as the person's own pick.
  await page.getByLabel("Country").press("u");
  await expect(page.getByLabel("Country")).toHaveValue("United States");
  expect((await read())[0].preset).toBeUndefined();
  await type("India");
  await expect(page.getByLabel("Country")).toHaveValue("United States");
});

test("reads and picks a dropdown drawn as a button, pressing nothing that sends", async ({ page }) => {
  await page.setContent(`<form><label for="d">Phone Device Type*</label>
    <button type="button" id="d" aria-haspopup="listbox">Select One</button>
    <label for="s">Send</label><button id="s" aria-haspopup="listbox">Select One</button></form>`);
  await page.evaluate(() => {
    window.sent = 0;
    document.addEventListener("submit", (event) => (event.preventDefault(), window.sent++));
    const opener = document.getElementById("d");
    opener.addEventListener("click", () => {
      const shownList = document.querySelector("ul");
      if (shownList) return shownList.remove();
      const list = document.createElement("ul");
      list.setAttribute("role", "listbox");
      for (const name of ["Landline", "Mobile"]) {
        const option = document.createElement("li");
        option.setAttribute("role", "option");
        option.textContent = name;
        option.addEventListener("click", () => ((opener.textContent = name), list.remove()));
        list.append(option);
      }
      document.body.append(list);
    });
  });
  const fields = await page.evaluate(readFormFields);
  expect(fields).toMatchObject([{ label: "Phone Device Type*", combo: true, filled: false, required: true }]);
  const offered = await page.evaluate(fillFormFields, [{ id: "p0", read: true }]);
  expect(offered.choices.p0).toEqual(["Landline", "Mobile"]);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect((await page.evaluate(fillFormFields, [{ id: "p0", value: "Pager" }])).failed).toEqual(["p0"]);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect((await page.evaluate(fillFormFields, [{ id: "p0", value: "Mobile" }])).filled).toEqual(["p0"]);
  await expect(page.locator("#d")).toHaveText("Mobile");
  expect((await page.evaluate(readFormFields))[0].filled).toBe(true);
  expect(await page.evaluate(() => window.sent)).toBe(0);
});

test("leaves out a box that is there to catch programs", async ({ page }) => {
  await page.setContent(`<label>Email <input></label>
    <label>Enter website. This input is for robots only, do not enter if you're human. <input name="website"></label>
    <input data-automation-id="beecatcher" aria-label="Website">`);
  expect((await page.evaluate(readFormFields)).map((field) => field.label)).toEqual(["Email"]);
});

test("questions in a pop-up headed Apply to are marked as part of an application", async ({ page }) => {
  const popUp = async (heading) => {
    await page.setContent(`<input aria-label="Search"><dialog><h2>${heading}</h2>
      <label>Your current annual CTC <input></label></dialog>`);
    await page.evaluate(() => document.querySelector("dialog").showModal());
    return page.evaluate(readFormFields);
  };
  expect(await popUp("Apply to Termgrid")).toMatchObject([{ label: "Your current annual CTC", applying: true }]);
  expect((await popUp("Send a message"))[0].applying).toBeUndefined();
});

test("an Applied button counts only where nothing else offers to apply", async ({ page }) => {
  const says = async (html) => {
    await page.setContent(html);
    return page.evaluate(showsAppliedButton);
  };
  expect(await says(`<div><button>Applied</button><button>Follow-up</button></div>`)).toBe(true);
  expect(await says(`<div><div class="MuiButton-root">Applied</div></div>`)).toBe(true);
  expect(await says(`<button>Applied</button><a href="/x">Apply now</a>`)).toBe(false);
  expect(await says(`<nav><button>Applied</button></nav><a href="/applied">Applied</a>`)).toBe(false);
  expect(await says(`<section class="similar-jobs"><button>Applied</button></section>`)).toBe(false);
  expect(await says(`<p>Applied</p><button hidden>Applied</button>`)).toBe(false);
});

// LinkedIn's: the question is a paragraph beside a fieldset with no legend, and
// each tick box is wrapped several times over.
test("names deeply wrapped tick boxes by the paragraph above them", async ({ page }) => {
  const deep = (inner) => `<div><div><div><div>${inner}</div></div></div></div>`;
  const tick = (words, n) =>
    deep(`<input type="checkbox" id="t${n}" name="t${n}-_r_5q_"><label for="t${n}">${words}</label>`);
  await page.setContent(`<form><p>Additional Questions</p>
    <div><p>Which industry did you work in?*</p>
      <fieldset aria-describedby="e"><div><div>${tick("Ecommerce", 1)}${tick("Adtech", 2)}</div></div></fieldset></div>
    <div><p>Anything else?</p><input></div></form>`);
  const [field] = await page.evaluate(readFormFields);
  expect([field.label, field.type, field.options]).toEqual([
    "Which industry did you work in?*",
    "checkboxes",
    ["Ecommerce", "Adtech"],
  ]);
});

test("names the two boxes of a date by the words over them", async ({ page }) => {
  await page.setContent(`
    <div><label>From<abbr>*</abbr></label><div role="group">
      <input aria-label="Month"><input aria-label="Year"></div></div>
    <fieldset><legend>To*</legend><input aria-label="Month"><input aria-label="Year"></fieldset>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => field.label)).toEqual(["From month", "From year", "To month", "To year"]);
});

test("the same tick box in each job block is its own box, not one question", async ({ page }) => {
  // As Workday draws Work Experience: every block's box has the same name.
  const job = (n) => `<div><h4>Work Experience ${n}</h4><label>Company <input></label>
    <label>I currently work here</label><div><input type="checkbox" name="currentlyWorkHere" aria-label="I currently work here"></div>
    <label>From <input></label></div>`;
  await page.setContent(`<form>${job(1)}${job(2)}</form>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => [field.label, field.type])).toEqual(
    [1, 2].flatMap(() => [
      ["Company", "text"],
      ["I currently work here", "checkbox"],
      ["From", "text"],
    ]),
  );
});

test("lists a dropdown drawn as a button where it stands, so it stays in its block", async ({ page }) => {
  const college = `<div><label>School or University <input></label>
    <label for="d">Degree</label><button type="button" id="d" aria-haspopup="listbox">Select One</button>
    <label>Field of Study <input></label></div>`;
  await page.setContent(college + college.replaceAll('"d"', '"e"'));
  const fields = await page.evaluate(readFormFields);
  const one = ["School or University", "Degree", "Field of Study"];
  expect(fields.map((field) => field.label)).toEqual([...one, ...one]);
});

test("names Workday's date boxes by their heading, not the value read out", async ({ page }) => {
  await page.setContent(`
    <fieldset><legend><label><span>From<abbr aria-hidden="true">*</abbr></span></label></legend>
      <div aria-hidden="true" id="now">current value is MM/YYYY</div>
      <div role="group" aria-labelledby="now">
        <input role="spinbutton" aria-label="Month"><input role="spinbutton" aria-label="Year"></div></fieldset>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => field.label)).toEqual(["From month", "From year"]);
});

test("a file box is the resume's when only its section's name says so", async ({ page }) => {
  const zone = `<div><div><div><div><div><div><p>Upload a file (5MB max)*</p>
    <div><button>Select files</button><input type="file" style="display: none"></div>
    </div></div></div></div></div></div></div>`;
  await page.setContent(`
    <div role="group" aria-labelledby="r"><h3 id="r">Resume/CV</h3>${zone}</div>
    <div role="group" aria-labelledby="c"><h3 id="c">Cover letter</h3>${zone}</div>
    <div role="group" aria-labelledby="p"><h3 id="p">Portfolio</h3>${zone}</div>`);
  const fields = await page.evaluate(readFormFields);
  expect(fields.map((field) => Boolean(field.resume))).toEqual([true, false, false]);
});

test("leaves a box after typing, for a site that only then counts the value", async ({ page }) => {
  await page.setContent(`<label>To month <input></label>`);
  await page.evaluate(() => {
    const box = document.querySelector("input");
    // As Workday's date: kept on leaving the box, and "06" shown as "6".
    box.addEventListener("focusout", () => {
      window.kept = box.value;
      box.value = String(Number(box.value));
    });
  });
  const [field] = await page.evaluate(readFormFields);
  expect((await page.evaluate(fillFormFields, [{ id: field.id, value: "06" }])).filled).toEqual([field.id]);
  expect(await page.evaluate(() => window.kept)).toBe("06");
  // The same answer again is no failure, though the box now reads otherwise.
  expect((await page.evaluate(fillFormFields, [{ id: field.id, value: "06" }])).failed).toEqual([]);
});

test("names a dropdown by its legend, though a hidden box stands beside its button", async ({ page }) => {
  // As Workday's questionnaire draws them.
  const question = (words) => `<fieldset><legend>${words}*</legend><div><div>
    <button type="button" aria-haspopup="listbox" aria-label=" Select One Required">Select One</button>
    <input type="text" style="display: none"></div></div></fieldset>`;
  await page.setContent(question("What is your notice period?") + question("Do you have a relative here?"));
  const fields = await page.evaluate(readFormFields);
  expect(fields.map(({ label, combo, required }) => [label, combo, required])).toEqual([
    ["What is your notice period?*", true, true],
    ["Do you have a relative here?*", true, true],
  ]);
});

test("presses Add only for the section asked, and never what would send or leave", async ({ page }) => {
  await page.setContent(`
    <h3>Work Experience</h3><h4>Work Experience 1</h4><button type="button">Add Another</button>
    <h3>Education</h3><button type="button">Add</button>
    <h3>Languages</h3><button type="button">Add</button>
    <form><button>Add education</button><a href="/more">Add education</a></form>
    <button type="button">Save and Continue</button>`);
  await page.evaluate(() => {
    window.pressed = [];
    const under = (node) => {
      let at = node;
      while (at && !/^H/.test(at.tagName)) at = at.previousElementSibling;
      return `${node.textContent} under ${at?.textContent}`;
    };
    document.addEventListener("click", (event) => window.pressed.push(under(event.target)));
  });
  // Only looking presses nothing, as the list of presses below shows.
  expect(await page.evaluate(`(${pressAddEntry})("experience", true)`)).toBe(true);
  expect(await page.evaluate(pressAddEntry, "experience")).toBe(true);
  expect(await page.evaluate(pressAddEntry, "education")).toBe(true);
  expect(await page.evaluate(() => window.pressed)).toEqual([
    "Add Another under Work Experience 1",
    "Add under Education",
  ]);
  await page.setContent(`<h3>Skills</h3><button type="button">Add</button>`);
  expect(await page.evaluate(pressAddEntry, "experience")).toBe(false);
});

test("takes the group round a plain Add, a plus button and a button that names what it adds", async ({ page }) => {
  await page.setContent(`
    <fieldset><legend>Employment history</legend><button type="button">+</button></fieldset>
    <button type="button">+ Add school</button>`);
  expect(await page.evaluate(pressAddEntry, "experience")).toBe(true);
  expect(await page.evaluate(pressAddEntry, "education")).toBe(true);
});
