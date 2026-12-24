// Reads the text of a .docx file without a library. A .docx is a zip file; the
// text lives in word/document.xml. Zip entries are read from the central
// directory and inflated with the browser's DecompressionStream.

const MAX_XML_BYTES = 20 * 1024 * 1024; // guards against zip bombs
const ENTRY = "word/document.xml";

const fail = (error) => ({ ok: false, error });
const NOT_DOCX = "This does not look like a Word .docx file. Save it as .docx or PDF, or paste the text.";

function findEndRecord(view) {
  const floor = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= floor; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

function findEntry(view, bytes, name) {
  const end = findEndRecord(view);
  if (end < 0) return null;
  let offset = view.getUint32(end + 16, true);
  const count = view.getUint16(end + 10, true);
  for (let n = 0; n < count && offset + 46 <= view.byteLength; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) return null;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const entryName = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (entryName === name) return { method, compressedSize, localOffset };
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

async function inflate(data) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_XML_BYTES) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  return new Blob(chunks).text();
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, code) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()];
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });

const TOKEN = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)\b[^>]*\/>|<\/w:p>/g;

export function xmlToText(xml) {
  let out = "";
  for (const match of xml.matchAll(TOKEN)) {
    if (match[1] !== undefined) out += decode(match[1]);
    else if (match[0].startsWith("<w:tab")) out += "\t";
    else out += "\n";
  }
  return out
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function readDocxText(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entry = findEntry(view, bytes, ENTRY);
  if (!entry) return fail(NOT_DOCX);

  const local = entry.localOffset;
  if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) return fail(NOT_DOCX);
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const data = bytes.subarray(start, start + entry.compressedSize);

  try {
    const xml = entry.method === 0 ? new TextDecoder().decode(data) : entry.method === 8 ? await inflate(data) : null;
    if (xml === null) return fail(NOT_DOCX);
    return { ok: true, text: xmlToText(xml) };
  } catch {
    return fail("Parakh could not read this Word file. Save it again as .docx or PDF, or paste the text.");
  }
}
