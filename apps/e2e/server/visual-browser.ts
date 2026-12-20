import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

/**
 * Starts Playwright's browser server in the official Docker image, for the visual tests
 * (tests/visual.spec.ts). Every machine then draws the screenshots with the same Linux, Chromium
 * and fonts, so one set of baselines fits a Windows PC, a Mac and CI alike.
 *
 * The image's version is read from the installed @playwright/test: a client and a server of
 * different versions refuse to talk, so a Dependabot bump must move both. `--detach` runs it in the
 * background (CI); without it, it runs in this terminal until Ctrl+C.
 *
 * The port is published on 127.0.0.1 only: the server has no authentication.
 */
const PORT = 3333;
const NAME = "stromblick-visual-browser";

const require = createRequire(import.meta.url);
const { version } = require("@playwright/test/package.json") as { version: string };
const detach = process.argv.includes("--detach");

const result = spawnSync(
  "docker",
  [
    "run",
    "--rm",
    "--init",
    "--ipc=host",
    ...(detach ? ["--detach"] : []),
    "--name",
    NAME,
    "--publish",
    `127.0.0.1:${String(PORT)}:${String(PORT)}`,
    "--workdir",
    "/home/pwuser",
    "--user",
    "pwuser",
    `mcr.microsoft.com/playwright:v${version}-noble`,
    "/bin/sh",
    "-c",
    `npx -y playwright@${version} run-server --port ${String(PORT)} --host 0.0.0.0`,
  ],
  { stdio: "inherit" },
);
if (result.status !== 0 || !detach) process.exit(result.status ?? 1);

// Detached: return only once the server listens, so the next CI step can connect at once.
const deadline = Date.now() + 120_000;
while (Date.now() < deadline) {
  const logs = spawnSync("docker", ["logs", NAME], { encoding: "utf8" });
  if (`${logs.stdout}${logs.stderr}`.includes("Listening on")) {
    console.log(`Visual browser ready at ws://127.0.0.1:${String(PORT)}/`);
    process.exit(0);
  }
  await new Promise((done) => setTimeout(done, 1000));
}
console.error("The visual browser did not start within 2 minutes");
process.exit(1);
