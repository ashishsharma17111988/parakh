// Turns a file the user picked into plain resume text. The three readers are
// loaded only when needed. Everything stays on this machine.

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const ACCEPT = ".pdf,.docx,.txt,.md";

const fail = (error) => ({ ok: false, error });
const extensionOf = (name) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

export async function readResumeFile(file, readers = {}) {
  if (file.size > MAX_FILE_BYTES) return fail("That file is larger than 5 MB. Use a smaller file, or paste the text.");
  const extension = extensionOf(file.name);

  if (extension === "txt" || extension === "md") return finish({ ok: true, text: await file.text() });
  if (extension === "docx")
    return finish(await (await import("./docx-text.js")).readDocxText(await file.arrayBuffer()));
  if (extension === "pdf")
    return finish(await (readers.pdf ?? (await import("./pdf-text.js")).readPdfText)(await file.arrayBuffer()));
  if (extension === "doc")
    return fail("Old .doc files are not supported. Save the file as .docx or PDF, or paste the text.");
  return fail("Parakh reads PDF, Word (.docx) and plain text files. Choose one of those, or paste the text.");
}

function finish(result) {
  if (!result.ok) return result;
  const text = result.text.replace(/\r\n?/g, "\n").trim();
  if (text.length < 20)
    return fail("That file has almost no text. Check that it is the right file, or paste the text.");
  return { ok: true, text };
}
