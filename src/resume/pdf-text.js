// Reads the text of a PDF with the vendored pdf.js (see ADR 0007). It only
// ever receives bytes the user picked and never loads anything from a URL.

const MAX_PAGES = 12;

// Tests pass their own loader because the browser build of pdf.js does not
// load in Node. The browser build is covered by an end to end test.
async function loadVendored() {
  return {
    pdfjs: await import("../vendor/pdfjs/pdf.min.mjs"),
    workerUrl: new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href,
  };
}

export async function readPdfText(buffer, { load = loadVendored } = {}) {
  let doc;
  try {
    const { pdfjs, workerUrl } = await load();
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      useSystemFonts: false,
      verbosity: 0,
    }).promise;
  } catch (error) {
    if (error?.name === "PasswordException") {
      return { ok: false, error: "This PDF is password protected. Save an unprotected copy, or paste the text." };
    }
    return { ok: false, error: "Parakh could not read this PDF. Export it again from your editor, or paste the text." };
  }

  try {
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join(" "));
    }
    const text = pages
      .join("\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (text.length < 20) {
      return {
        ok: false,
        error: "This PDF has no selectable text, so it may be a scan. Export a text based PDF, or paste the text.",
      };
    }
    return { ok: true, text };
  } catch {
    return { ok: false, error: "Parakh could not read this PDF. Export it again from your editor, or paste the text." };
  } finally {
    doc.destroy();
  }
}
