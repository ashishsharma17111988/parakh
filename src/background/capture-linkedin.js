// Saves the text of the user's own LinkedIn profile page, read from the open
// tab after the user clicked the Parakh icon there. Parakh never fetches
// LinkedIn itself, so nothing here can run without the user on that page.

import { fail } from "../tools/result.js";
import { MAX_LINKEDIN_CHARS, PROFILE_KEY } from "../tools/profile.js";
import { parseLinkedInUrl } from "../settings/profile-form.js";
import { ownSections } from "../tools/linkedin-text.js";

export function createCaptureLinkedIn({ readPage, loadPage, storage }) {
  return async function captureLinkedIn() {
    const front = await readPage();
    if (!front.ok) return front;

    const url = parseLinkedInUrl(front.data.url);
    if (!url)
      return fail(
        "This tab is not a LinkedIn profile. Open your own profile (the address starts with linkedin.com/in/) and try again.",
      );

    // Only a profile is scrolled, then read again with what that brought in.
    await loadPage();
    const page = await readPage();
    if (!page.ok) return page;

    const text = ownSections(page.data.text)
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (text.length < 200)
      return fail(
        "The profile page has almost no text yet. Wait for it to finish loading, scroll once, and try again.",
      );

    const saved = text.slice(0, MAX_LINKEDIN_CHARS);
    await storage.update(PROFILE_KEY, (current) => ({ ...(current ?? {}), linkedinText: saved, linkedinUrl: url }));
    return { ok: true, data: { characters: saved.length, truncated: text.length > MAX_LINKEDIN_CHARS } };
  };
}
