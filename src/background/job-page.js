// The job text a check works on: the open tab, or what the user pasted when the
// tab cannot be read. offerPaste tells the popup to show the box for that.

// The server refuses shorter pages for the same reason.
export const MIN_PAGE_CHARS = 80;
export const MAX_PASTED_CHARS = 50_000;

const fail = (error) => ({ ok: false, error });
const unreadable = (error) => ({ ok: false, error, offerPaste: true });

function pastedPage(text) {
  if (typeof text !== "string" || text.trim().length < MIN_PAGE_CHARS) {
    return fail(`Paste the whole job description, at least ${MIN_PAGE_CHARS} characters.`);
  }
  if (text.length > MAX_PASTED_CHARS)
    return fail(`That text is too long. Paste only the job description, at most ${MAX_PASTED_CHARS} characters.`);
  return { ok: true, data: { title: "Pasted job text", url: "", text } };
}

export function createJobPage(readPage) {
  return async function jobPage({ pastedText } = {}) {
    if (pastedText !== undefined) return pastedPage(pastedText);
    const page = await readPage();
    if (!page.ok) return unreadable(page.error);
    return page.data.text.trim().length < MIN_PAGE_CHARS
      ? unreadable("This page has almost no text Parakh can read. Paste the job text below.")
      : page;
  };
}
