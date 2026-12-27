// Runs the real Parakh server from server/ on a free port, so it does not
// disturb one you have running on 8000.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const SERVER = resolve("server");
const windows = process.platform === "win32";

// PARAKH_PYTHON, or server/.venv as server/README.md sets it up, or what is on the path.
function python() {
  if (process.env.PARAKH_PYTHON) return process.env.PARAKH_PYTHON;
  const own = resolve(SERVER, windows ? ".venv/Scripts/python.exe" : ".venv/bin/python");
  if (existsSync(own)) return own;
  return windows ? "python" : "python3";
}

export async function startPythonServer({ modelUrl }) {
  const child = spawn(python(), ["-m", "uvicorn", "parakh.main:app", "--port", "0"], {
    cwd: SERVER,
    env: {
      ...process.env,
      // These win over server/.env, so a test never uses your real key or a paid service.
      PARAKH_PROVIDER: "compatible",
      PARAKH_BASE_URL: modelUrl,
      PARAKH_MODEL: "scripted",
      PARAKH_API_KEY: "",
      OPENAI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
  });
  let log = "";
  const url = await new Promise((started, failed) => {
    const stopped = (why) =>
      failed(
        new Error(
          `The Parakh server did not start (${why}). Install it first: pip install -r server/requirements.txt\n${log}`,
        ),
      );
    const read = (chunk) => {
      log += chunk;
      const found = log.match(/running on (http:\/\/127\.0\.0\.1:\d+)/);
      if (found) started(found[1]);
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", (error) => stopped(error.message));
    child.on("exit", (code) => stopped(`exit code ${code}`));
  });

  return {
    url,
    log: () => log,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill();
      await once(child, "exit");
    },
  };
}
