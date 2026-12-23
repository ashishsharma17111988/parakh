// The tracker list: the one place that knows the shape of a saved job. The
// save_application tool, the popup's save button and the tracker page use it,
// so they cannot drift apart. Storage is injected and encrypts this key.

export const APPLICATIONS_KEY = "applications";
export const MAX_APPLICATIONS = 500;
export const STATUSES = ["saved", "applied", "interviewing", "rejected", "skipped"];

// Only web addresses are kept, so a saved link is always safe to click.
export function cleanUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

const asList = (value) => (Array.isArray(value) ? value : []);
export const sortByScore = (list) => [...list].sort((a, b) => b.score - a.score || b.savedAt.localeCompare(a.savedAt));

export async function listApplications(storage) {
  return sortByScore(asList(await storage.get(APPLICATIONS_KEY)));
}

// Saving the same job again (same address, or same id) updates it and keeps the
// status the user chose. Anything left undefined keeps its earlier value.
export async function saveApplication(storage, { id, savedAt, url, ...fields }) {
  let saved = null;
  let replaced = false;
  await storage.update(APPLICATIONS_KEY, (current) => {
    const list = asList(current);
    const existing = list.find((entry) => (url ? entry.url === url : entry.id === id));
    const given = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    replaced = existing !== undefined;
    saved = { company: "", notes: "", notMet: [], status: "saved", ...existing, ...given, id: existing?.id ?? id, url: url ?? null, savedAt };
    return [saved, ...list.filter((entry) => entry !== existing)].slice(0, MAX_APPLICATIONS);
  });
  return { saved, replaced };
}

export async function setStatus(storage, id, status) {
  if (!STATUSES.includes(status)) return;
  await storage.update(APPLICATIONS_KEY, (current) => asList(current).map((entry) => (entry.id === id ? { ...entry, status } : entry)));
}

export async function removeApplication(storage, id) {
  await storage.update(APPLICATIONS_KEY, (current) => asList(current).filter((entry) => entry.id !== id));
}
