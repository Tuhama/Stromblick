import { expect, test } from "@playwright/test";
import {
  HealthResponse,
  ProblemDetails,
  ReadingsResponse,
  SeriesListResponse,
  StatusResponse,
} from "@stromblick/shared";
import { snapshotOf } from "../support/api-snapshot";

/**
 * Deployment check: the same read-only requests against any deployment, compared with golden files
 * made from the current one (Vercel + Railway). Run before and after a move to another host: the
 * diff is the list of what the move changed. See apps/e2e/README.md.
 *
 * Only what is deterministic on a live site is compared: headers, the series catalogue and readings
 * of a week long past. Live answers (/status) are checked against their schema only.
 *
 * Uses Playwright's plain `test`: the seed, the fixed clock and the e2e API don't exist out there.
 */
test.skip(
  process.env.E2E_DEPLOYMENT_URL === undefined,
  "Set E2E_DEPLOYMENT_URL to the deployment to check, e.g. https://stromblick-de.vercel.app",
);

const PAGES = ["/", "/tomorrow", "/explorer", "/explain", "/impressum", "/datenschutz"];

/** Headers of a page that the hosting sets, and that a move could lose or change. */
const PAGE_HEADERS = [
  "content-type",
  "cache-control",
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
];

/** A week long past: SMARD no longer revises it, so its readings are the same every day. */
const PAST_WEEK = "from=2026-11-02&to=2026-11-08";

function pick(headers: Record<string, string>, names: readonly string[]) {
  return Object.fromEntries(names.map((name) => [name, headers[name] ?? null]));
}

test("every page answers with the same status and headers", async ({ request }) => {
  const pages: Record<string, unknown> = {};
  for (const path of PAGES) {
    const response = await request.get(path);
    pages[path] = { status: response.status(), headers: pick(response.headers(), PAGE_HEADERS) };
  }
  expect(`${JSON.stringify(pages, null, 2)}\n`).toMatchSnapshot("pages.json");
});

test("a hashed asset keeps its type and caching headers", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  expect(script, "index.html must load a script from /assets/").toBeDefined();
  const response = await request.get(script ?? "");
  const answer = {
    status: response.status(),
    headers: pick(response.headers(), ["content-type", "cache-control"]),
  };
  expect(`${JSON.stringify(answer, null, 2)}\n`).toMatchSnapshot("asset.json");
});

test("an unknown path gets the app, not a 404 page", async ({ request }) => {
  const response = await request.get("/explorer/does-not-exist");
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain('<div id="root"');
});

const API_CASES = [
  { name: "health", path: "/health", schema: HealthResponse },
  { name: "series-list", path: "/series", schema: SeriesListResponse },
  {
    name: "price-past-week",
    path: `/series/price-day-ahead/readings?${PAST_WEEK}`,
    schema: ReadingsResponse,
  },
  {
    name: "solar-past-week",
    path: `/series/generation-solar/readings?${PAST_WEEK}`,
    schema: ReadingsResponse,
  },
  {
    name: "error-unknown-series",
    path: `/series/no-such-series/readings?${PAST_WEEK}`,
    schema: ProblemDetails,
  },
];

for (const { name, path, schema } of API_CASES) {
  test(`GET /api${path} answers as before`, async ({ request }) => {
    const response = await request.get(`/api${path}`);
    expect(await snapshotOf(response, schema)).toMatchSnapshot(`api-${name}.json`);
  });
}

test("GET /api/status fits its schema (live data, so no golden file)", async ({ request }) => {
  const response = await request.get("/api/status");
  expect(response.status()).toBe(200);
  StatusResponse.parse(await response.json());
});
