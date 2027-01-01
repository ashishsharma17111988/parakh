// Ollama refuses a request that names an extension as its sender. Parakh leaves
// the sender out of its own requests to Ollama, so nobody has to change
// Ollama's settings. Websites are still refused (ADR 0030).

const RULE_ID = 1;

export function createOllamaHttp({ http, rules, extensionId, ollamaUrl }) {
  const { origin } = new URL(ollamaUrl);
  const rule = {
    id: RULE_ID,
    action: { type: "modifyHeaders", requestHeaders: [{ header: "origin", operation: "remove" }] },
    condition: { urlFilter: `|${origin}/`, initiatorDomains: [extensionId], resourceTypes: ["xmlhttprequest"] },
  };
  return async (url, options) => {
    // Chrome forgets a session rule when it restarts, so it is set again each time.
    if (new URL(url).origin === origin) await rules.updateSessionRules({ removeRuleIds: [RULE_ID], addRules: [rule] });
    return http(url, options);
  };
}
