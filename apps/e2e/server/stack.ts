import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";

/**
 * Starts what the browser needs, in one process: the API with its seeded database and fake model,
 * and the built web app behind Vercel's headers. Lighthouse CI runs this as its server command
 * (see lighthouserc.json) and stops it with SIGTERM when it is done. Test-only; nothing deploys it.
 *
 * Needs the migrated database and `pnpm --filter @stromblick/web build` first. The ports and the
 * API's settings are the ones in playwright.config.ts.
 */
const API_PORT = 3101;
const WEB_PORT = 4173;
const API_URL = `http://localhost:${String(API_PORT)}`;
const WEB_URL = `http://localhost:${String(WEB_PORT)}`;
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgresql://stromblick:stromblick@localhost:5432/stromblick_e2e";
const READY_TIMEOUT_MS = 60_000;

const children: ChildProcess[] = [];

function start(cwd: string, script: string, env: Record<string, string>): void {
  // Node itself, not a package manager: stopping the child then stops the server.
  const child = spawn(process.execPath, ["--import", "tsx", script], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "inherit", "inherit"],
  });
  child.on("exit", (code, signal) => {
    // A server that stops while we are not shutting down is a failure Lighthouse must not hide.
    if (!stopping) {
      console.error(`${script} stopped early (code ${String(code)}, signal ${String(signal)})`);
      stop(1);
    }
  });
  children.push(child);
}

let stopping = false;
function stop(code: number): void {
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  process.exit(code);
}
process.on("SIGTERM", () => {
  stop(0);
});
process.on("SIGINT", () => {
  stop(0);
});

async function waitFor(url: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`${url} did not answer within ${String(READY_TIMEOUT_MS / 1000)} seconds`);
}

const root = resolve(import.meta.dirname, "../../..");
start(resolve(root, "apps/api"), "src/e2e/server.ts", {
  NODE_ENV: "test",
  PORT: String(API_PORT),
  LOG_LEVEL: "warn",
  DATABASE_URL,
  INGEST_SECRET: "e2e-only-secret-e2e-only-secret-0000",
  CORS_ORIGINS: WEB_URL,
});
start(resolve(root, "apps/e2e"), "server/web.ts", {
  E2E_WEB_PORT: String(WEB_PORT),
  E2E_API_URL: API_URL,
});

try {
  await waitFor(`${API_URL}/health`);
  await waitFor(WEB_URL);
  // Lighthouse CI waits for this line (startServerReadyPattern).
  console.log("Stack ready");
} catch (err) {
  console.error(err);
  stop(1);
}
