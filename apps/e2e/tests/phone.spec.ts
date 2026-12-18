import type { Locator } from "@playwright/test";
import { expect, test } from "../support/test";

/**
 * Layout at phone width, which jsdom can't check: it has no layout. 360 px is the narrowest common
 * phone, 390 px a current one. Both languages, because the German labels are longer.
 */
const WIDTHS = [360, 390];
const LANGUAGES = [
  { locale: "en-US", language: "English", lowest: "Lowest" },
  { locale: "de-DE", language: "German", lowest: "Niedrigster" },
] as const;

/**
 * Whether some elements sit on one row: one horizontal line crosses all of them. Their tops differ
 * when they are aligned on the text baseline in different font sizes, so the tops can't be compared.
 */
async function onOneRow(elements: Locator): Promise<boolean> {
  const boxes = await elements.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { top, bottom } = node.getBoundingClientRect();
      return { top, bottom };
    }),
  );
  return Math.max(...boxes.map((box) => box.top)) < Math.min(...boxes.map((box) => box.bottom));
}

for (const width of WIDTHS) {
  for (const { locale, language, lowest } of LANGUAGES) {
    test.describe(`phone, ${String(width)} px, ${language}`, () => {
      test.use({ viewport: { width, height: 800 }, locale, isMobile: true, hasTouch: true });

      test("fits the navigation on one row", async ({ page }) => {
        await page.goto("/");
        const links = page
          .getByRole("navigation", { name: /^(Main|Hauptnavigation)$/ })
          .getByRole("link");
        await expect(links).toHaveCount(4);
        expect(await onOneRow(links)).toBe(true);
      });

      test("shows each price figure with its unit on one row, and the time under the price", async ({
        page,
      }) => {
        await page.goto("/");
        const figure = page.getByText(lowest, { exact: true }).locator("..");
        await expect(figure).toBeVisible();
        const [price, time] = [figure.locator("dd").first(), figure.locator("dd").nth(1)];
        expect(await onOneRow(figure.locator("dt").or(price))).toBe(true);
        const priceBox = await price.boundingBox();
        const timeBox = await time.boundingBox();
        expect(timeBox?.x).toBe(priceBox?.x);
      });
    });
  }
}
