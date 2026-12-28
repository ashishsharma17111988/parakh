// What a page says about itself. These functions run inside the web page through
// chrome.scripting.executeScript, so each must stay self contained: no imports
// and no outside variables. They only read.

// Is this a create-account page? Sign-in pages have one current password, so
// only a second password box, or one marked as new, counts. Values are never read.
export function asksForNewPassword() {
  const boxes = [...document.querySelectorAll("input[type='password']")].filter((box) =>
    box.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
  return boxes.length > 1 || boxes.some((box) => box.autocomplete === "new-password");
}

// Does this page say an application was received? A page that still has a form
// on it does not count, whatever it says. "Already applied" counts only where the
// page also names the job, since job lists say it about other postings.
export function showsConfirmation(title) {
  const boxes = [...document.querySelectorAll("input:not([type='hidden'], [type='submit']), textarea, select")];
  const shown = boxes.filter((box) => box.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  if (shown.length >= 3) return false;
  const said =
    /thank(s| you) for (applying|your application)|(your )?application (has been|was) (successfully )?(submitted|received|sent)|application (submitted|sent) successfully|we('ve| have) received your application/i;
  const already = /you(['\u2019]ve| have)? already applied (for|to) this (job|position|role)/i;
  const text = document.body.innerText.slice(0, 5000);
  const named = Boolean(title) && text.toLowerCase().includes(title.toLowerCase());
  return said.test(text) || (named && already.test(text));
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

// Does the site itself show this job as applied to, with an "Applied" button
// where "Apply" would be? A page that still offers to apply does not count, nor
// does a button among other jobs or in the navigation.
export function showsAppliedButton() {
  const beside = "aside, nav, [role='navigation'], [role='tablist'], [class*='similar' i], [id*='similar' i]";
  const said = [...document.querySelectorAll("button, [role='button'], a, [class*='btn' i], [class*='button' i]")]
    .filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !one.closest(beside))
    .map((one) => ({ link: one.tagName === "A", words: one.innerText.trim() }));
  const offers = /^(easy )?apply( now| for (this )?job)?$/i;
  const done = /^((already )?applied|application submitted)$/i;
  return said.some(({ link, words }) => !link && done.test(words)) && !said.some(({ words }) => offers.test(words));
}
