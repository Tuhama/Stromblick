import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";

/**
 * Visual regression: screenshots of every page compared with committed baselines, in light and
 * dark, English and German, at desktop and phone width.
 *
 * Deterministic on purpose: the seed and the fixed clock (support/test.ts) give every run the same
 * data and time, reduced motion makes the charts draw without animation, and the test waits for
 * the web fonts. The comparison thresholds are in playwright.config.ts (expect.toHaveScreenshot).
 *
 * Update the baselines after an intended change: `pnpm --filter @stromblick/e2e e2e visual
 * --update-snapshots`, then look at the new PNGs in the diff before committing them.
 */
const PAGES = [
  { path: "/", name: "overview", charts: true },
  { path: "/tomorrow", name: "tomorrow", charts: true },
  { path: "/explorer", name: "explorer", charts: true },
  { path: "/explain", name: "explain", charts: false },
  { path: "/impressum", name: "impressum", charts: false },
  { path: "/datenschutz", name: "datenschutz", charts: false },
] as const;

const VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 900 } },
  { name: "phone", size: { width: 375, height: 812 } },
] as const;

const MODES = [
  { colorScheme: "light", locale: "en-US", language: "en" },
  { colorScheme: "light", locale: "de-DE", language: "de" },
  { colorScheme: "dark", locale: "en-US", language: "en" },
  { colorScheme: "dark", locale: "de-DE", language: "de" },
] as const;

test.skip(
  process.env.E2E_VISUAL_BROWSER_WS === undefined,
  "Visual baselines come from the browser in the Playwright Docker image; see apps/e2e/README.md",
);

/** Waits until the page has drawn everything a screenshot should hold. */
async function settle(page: Page, charts: boolean) {
  await page.waitForLoadState("networkidle");
  if (charts) await expect(page.locator("canvas").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const viewport of VIEWPORTS) {
  for (const mode of MODES) {
    test.describe(`visual, ${viewport.name}, ${mode.colorScheme}, ${mode.language}`, () => {
      test.use({
        viewport: viewport.size,
        colorScheme: mode.colorScheme,
        locale: mode.locale,
        reducedMotion: "reduce",
      });

      for (const { path, name, charts } of PAGES) {
        test(`${path} looks as before`, async ({ page }) => {
          await page.goto(path);
          await settle(page, charts);
          await expect(page).toHaveScreenshot(
            `${name}-${viewport.name}-${mode.colorScheme}-${mode.language}.png`,
            { fullPage: true },
          );
        });
      }
    });
  }
}
