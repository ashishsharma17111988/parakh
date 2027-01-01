// Thin wrapper over a chrome.storage area. update() serialises read, change,
// write cycles so two saves in a row cannot overwrite each other.

export function createStorage(area) {
  let queue = Promise.resolve();

  return {
    async get(key) {
      const result = await area.get(key);
      return result[key];
    },

    async set(key, value) {
      await area.set({ [key]: value });
    },

    async has(key) {
      return key in (await area.get(key));
    },

    async remove(key) {
      await area.remove(key);
    },

    async removeAllBut(kept = []) {
      const keys = Object.keys(await area.get(null));
      await area.remove(keys.filter((key) => !kept.includes(key)));
    },

    update(key, updater) {
      const run = queue.then(async () => {
        const current = (await area.get(key))[key];
        const next = await updater(current);
        await area.set({ [key]: next });
        return next;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}
