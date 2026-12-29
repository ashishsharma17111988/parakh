// Which engine runs the agent. The build rewrites ENGINE (scripts/engine.mjs):
// "server" asks the Parakh server on this computer, "browser" runs the agent
// here and calls the chosen AI service with the person's key (ADR 0028).

import { createBrowserAgent } from "../engine/client.js";
import { createAgentServer } from "./agent-server.js";

export const ENGINE = "server";

const http = (url, options) => globalThis.fetch(url, options);

export const createAgent = (engine = ENGINE) =>
  engine === "browser"
    ? createBrowserAgent({ http, permissions: globalThis.chrome?.permissions })
    : createAgentServer();
