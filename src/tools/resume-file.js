// The resume file itself, kept to attach to application forms (ADR 0021). It is
// stored encrypted, never sent to the server, and leaves only for a form the
// person pressed Fill on.

export const RESUME_FILE_KEY = "resumeFile";
// Stored as text and then encrypted, so it grows to about twice this.
export const MAX_KEPT_BYTES = 3 * 1024 * 1024;

const TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
};

function toBase64(bytes) {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

export const readKeptResume = async (storage) => (await storage.get(RESUME_FILE_KEY)) ?? null;
export const removeKeptResume = (storage) => storage.remove(RESUME_FILE_KEY);

// False when the file is too big to keep. An older kept file is dropped then,
// or forms would get a resume the person has replaced.
export async function keepResume(storage, file) {
  if (file.size > MAX_KEPT_BYTES) {
    await removeKeptResume(storage);
    return false;
  }
  const extension = file.name.split(".").pop().toLowerCase();
  const data = toBase64(new Uint8Array(await file.arrayBuffer()));
  await storage.set(RESUME_FILE_KEY, { name: file.name, type: TYPES[extension] ?? file.type, data });
  return true;
}
