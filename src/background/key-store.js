// The OpenAI key lives here and nowhere else. Only the service worker reads
// it. The settings page asks "is a key saved?" and never gets the key back.
// Messages here must never contain the key.

export const API_KEY_STORAGE_KEY = "apiKey";
const STORAGE_KEY = API_KEY_STORAGE_KEY;
const SHAPE = /^sk-[A-Za-z0-9_-]{20,200}$/;

export function createKeyStore(storage) {
  return {
    async isSaved() {
      return storage.has(STORAGE_KEY);
    },

    get() {
      return storage.get(STORAGE_KEY);
    },

    async save(raw) {
      const key = typeof raw === "string" ? raw.trim() : "";
      if (!SHAPE.test(key)) {
        return { ok: false, error: "That does not look like an OpenAI key. Keys start with sk- and have no spaces. Copy it again from platform.openai.com." };
      }
      await storage.set(STORAGE_KEY, key);
      return { ok: true, data: { saved: true } };
    },

    async remove() {
      await storage.remove(STORAGE_KEY);
      return { ok: true, data: { saved: false } };
    },
  };
}
