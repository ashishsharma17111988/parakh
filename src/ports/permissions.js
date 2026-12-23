// The OpenAI address is an optional host permission. Chrome only grants it
// when asked from a click, so this is called from the settings page.

const ORIGINS = ["https://api.openai.com/*"];

export function createPermissions(chromeApi) {
  return {
    has: () => chromeApi.permissions.contains({ origins: ORIGINS }),
    request: () => chromeApi.permissions.request({ origins: ORIGINS }),
  };
}
