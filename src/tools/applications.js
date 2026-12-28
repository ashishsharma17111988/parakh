// The tracker list: the one place that knows the shape of a saved job. The
// save_application tool, the popup's save button and the tracker page use it,
// so they cannot drift apart. Storage is injected and encrypts this key.

export const APPLICATIONS_KEY = "applications";
export const MAX_APPLICATIONS = 500;
export const STATUSES = ["saved", "applying", "applied", "skipped", "closed"];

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

export const jobName = ({ title, company }) => (company ? `${title} at ${company}` : title);

const asList = (value) => (Array.isArray(value) ? value : []);
export const sortByScore = (list) =>
  [...list].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.savedAt.localeCompare(a.savedAt));

export async function listApplications(storage) {
  return sortByScore(asList(await storage.get(APPLICATIONS_KEY)));
}

// A job the user picked is saved. One that was only rated counts as skipped.
function statusAfter(earlier, picked) {
  if (!picked) return earlier ?? "skipped";
  return earlier === undefined || earlier === "skipped" ? "saved" : earlier;
}

// A full list drops the oldest skipped job first, so picked jobs are kept.
function trim(list) {
  if (list.length <= MAX_APPLICATIONS) return list;
  const oldest = list.findLastIndex((entry) => entry.status === "skipped");
  return list.toSpliced(oldest === -1 ? list.length - 1 : oldest, 1);
}

// Writing the same job again (same address, or same id) updates it. Anything
// left undefined keeps its earlier value, and so does a status the user chose.
export async function saveApplication(storage, { id, savedAt, url, ...fields }, { picked = true } = {}) {
  let saved = null;
  let replaced = false;
  await storage.update(APPLICATIONS_KEY, (current) => {
    const list = asList(current);
    const existing = list.find((entry) => (url ? entry.url === url : entry.id === id));
    const given = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    const status = statusAfter(existing?.status, picked);
    replaced = existing !== undefined;
    saved = {
      company: "",
      notes: "",
      notMet: [],
      ...existing,
      ...given,
      status,
      id: existing?.id ?? id,
      url: url ?? null,
      savedAt,
    };
    return trim([saved, ...list.filter((entry) => entry !== existing)]);
  });
  return { saved, replaced };
}

export async function updateApplication(storage, { id, url }, fields) {
  await storage.update(APPLICATIONS_KEY, (current) =>
    asList(current).map((entry) => ((url ? entry.url === url : entry.id === id) ? { ...entry, ...fields } : entry)),
  );
}

// seen: Parakh read the closed notice itself, rather than being told.
// byYou: the person pressed Skip. Every job starts as skipped, so only this one
// is shown to them as a job they passed over.
export async function setStatus(storage, id, status, { now = new Date(), seen = false, url, byYou = false } = {}) {
  if (!STATUSES.includes(status)) return;
  const at = now.toISOString();
  const when =
    { applied: { appliedAt: at }, closed: { closedAt: at, closedSeen: seen, closedUrl: cleanUrl(url) } }[status] ?? {};
  await storage.update(APPLICATIONS_KEY, (current) =>
    asList(current).map((entry) =>
      entry.id === id
        ? { ...entry, status, ...when, skippedAt: byYou && status === "skipped" ? at : undefined }
        : entry,
    ),
  );
}

// LinkedIn adds tracking to every link, so there only the posting's number counts.
// Its search and collection pages show a posting beside the list, named by
// currentJobId.
function postingOf(address) {
  const linkedIn =
    /^https:\/\/(?:[a-z]+\.)?linkedin\.com\/jobs\/(?:view\/(?:[^/?]*-)?(\d+)|[^?]*\?(?:.*&)?currentJobId=(\d+))/.exec(
      address ?? "",
    );
  return linkedIn ? `linkedin:${linkedIn[1] ?? linkedIn[2]}` : address;
}

const slug = (words) =>
  String(words ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// A career page such as careers.acme.com/jobs/data-engineer-123 names the job
// in its address even when the page itself only says it is closed.
function addressNames(address, { title, company }) {
  if (!address || !slug(title) || !slug(company)) return false;
  const { hostname, pathname } = new URL(address);
  return (
    hostname.replace(/[^a-z0-9]/g, "").includes(slug(company).replaceAll("-", "")) &&
    `-${slug(pathname)}-`.includes(`-${slug(title)}-`)
  );
}

const samePosting = (job, address) => [job.url, job.closedUrl].map(postingOf).includes(postingOf(address));
// The tracked job whose own posting is at this address, or undefined.
export function jobAt(list, url) {
  const address = cleanUrl(url);
  return address ? list.find((job) => samePosting(job, address)) : undefined;
}

const isFinished = (job) => job.status === "applied" || job.status === "closed" || Boolean(job.skippedAt);

// The finished jobs a tab's address or title points at, before its text is read.
export function couldBeAbout(list, { url, title }) {
  const address = cleanUrl(url);
  if (!address) return [];
  const heading = String(title ?? "").toLowerCase();
  return list.filter(
    (job) =>
      isFinished(job) &&
      (samePosting(job, address) ||
        addressNames(address, job) ||
        Boolean(job.title && heading.includes(job.title.toLowerCase()))),
  );
}

// The job this page is about that is applied to, or else closed, or else skipped
// by the person, or null. The same posting has a
// different address on each website, so its title and company also count,
// when both are near the top of the page.
export function findFinished(list, { url, title, text }) {
  const top = `${title ?? ""}\n${String(text ?? "").slice(0, 3000)}`.toLowerCase();
  const named = (part) => Boolean(part) && top.includes(part.toLowerCase());
  const address = cleanUrl(url);
  const about = (status, counts = () => true) => {
    const jobs = list.filter((job) => job.status === status && counts(job));
    return (
      jobs.find((job) => address && samePosting(job, address)) ??
      jobs.find((job) => named(job.title) && named(job.company)) ??
      jobs.find((job) => addressNames(cleanUrl(url), job))
    );
  };
  return about("applied") ?? about("closed") ?? about("skipped", (job) => job.skippedAt) ?? null;
}

export async function removeApplication(storage, id) {
  await storage.update(APPLICATIONS_KEY, (current) => asList(current).filter((entry) => entry.id !== id));
}
