import { defineConfig, devices } from "@playwright/test";

const API_PORT = 3101;
const WEB_PORT = 4173;
const API_URL = `http://localhost:${String(API_PORT)}`;
const WEB_URL = `http://localhost:${String(WEB_PORT)}`;
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgresql://stromblick:stromblick@localhost:5432/stromblick_e2e";
const CI = process.env.CI !== undefined;
/**
 * The browser in the Playwright Docker image (`pnpm --filter @stromblick/e2e visual:browser`).
 * Visual baselines are only made and compared there, so a Windows PC, a Mac and the Linux CI
 * runner all draw the same pixels. Without it the visual tests are skipped.
 */
const VISUAL_BROWSER = process.env.E2E_VISUAL_BROWSER_WS;
/**
 * A real deployment for tests/deployment.spec.ts, e.g. https://stromblick-de.vercel.app. With it
 * set, no local server starts: the run only reads from that deployment.
 */
const DEPLOYMENT = process.env.E2E_DEPLOYMENT_URL;

export default defineConfig({
  testDir: "./tests",
  // One baseline per snapshot, not one per operating system: JSON is the same everywhere, and the
  // screenshots all come from the browser in the Docker image (see VISUAL_BROWSER).
  snapshotPathTemplate: "{testDir}/{testFilePath}-snapshots/{arg}{ext}",
  // The tests share one database and one clock, so they run one after the other.
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  expect: {
    // How different a screenshot may be from its baseline before tests/visual.spec.ts fails.
    toHaveScreenshot: {
      maxDiffPixels: 1,
      threshold: 0.2,
    },
  },
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // For a machine without Playwright's own browser: E2E_CHROME_PATH=/usr/bin/google-chrome.
    launchOptions: { executablePath: process.env.E2E_CHROME_PATH },
  },
  projects: [
    {
      name: "chromium",
      testIgnore: ["visual.spec.ts", "deployment.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "visual",
      testMatch: "visual.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        // <loopback>: the browser in the container reaches this machine's localhost (the web app).
        ...(VISUAL_BROWSER === undefined
          ? {}
          : { connectOptions: { wsEndpoint: VISUAL_BROWSER, exposeNetwork: "<loopback>" } }),
      },
    },
    {
      name: "deployment",
      testMatch: "deployment.spec.ts",
      use: { baseURL: DEPLOYMENT },
    },
  ],
  webServer:
    DEPLOYMENT !== undefined
      ? []
      : [
          {
            // The seed and the fake model live in the API's own e2e entry. Needs the migrated database.
            command: "pnpm --filter @stromblick/api e2e-server",
            url: `${API_URL}/health`,
            env: {
              NODE_ENV: "test",
              PORT: String(API_PORT),
              LOG_LEVEL: "warn",
              DATABASE_URL,
              INGEST_SECRET: "e2e-only-secret-e2e-only-secret-0000",
              CORS_ORIGINS: WEB_URL,
            },
            reuseExistingServer: !CI,
            timeout: 60_000,
          },
          {
            // Serves apps/web/dist with the headers of apps/web/vercel.json. Build the web app first.
            command: "pnpm exec tsx server/web.ts",
            url: WEB_URL,
            env: { E2E_WEB_PORT: String(WEB_PORT), E2E_API_URL: API_URL },
            reuseExistingServer: !CI,
            timeout: 30_000,
          },
        ],
});
