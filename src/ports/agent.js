// Which engine runs the agent. The build rewrites ENGINE (scripts/engine.mjs):
// "server" asks the Parakh server on this computer, "browser" runs the agent
// here and calls the chosen AI service with the person's key (ADR 0028).

import { createBrowserAgent } from "../engine/client.js";
import { OLLAMA_URL } from "../engine/model/providers.js";
import { createAgentServer } from "./agent-server.js";
import { createOllamaHttp } from "./ollama-access.js";

export const ENGINE = "server";

const http = (url, options) => globalThis.fetch(url, options);

function browserAgent() {
  const { permissions, declarativeNetRequest: rules, runtime } = globalThis.chrome ?? {};
  return createBrowserAgent({
    http: createOllamaHttp({ http, rules, extensionId: runtime?.id, ollamaUrl: OLLAMA_URL }),
    permissions,
  });
}

export const createAgent = (engine = ENGINE) => (engine === "browser" ? browserAgent() : createAgentServer());
