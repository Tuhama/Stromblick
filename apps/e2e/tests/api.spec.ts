import {
  HealthResponse,
  ProblemDetails,
  ReadingsResponse,
  SeriesListResponse,
  StatusResponse,
  TomorrowResponse,
} from "@stromblick/shared";
import type { z } from "zod";
import { snapshotOf } from "../support/api-snapshot";
import { expect, test } from "../support/test";

/**
 * API regression: fixed requests against the seeded API, through the web server's /api rewrite
 * (the same door the browser uses). Each answer must fit its shared schema and match its golden
 * file in api.spec.ts-snapshots/.
 *
 * Update the golden files after an intended change: `pnpm --filter @stromblick/e2e e2e api
 * --update-snapshots`, then read the JSON diff before committing it.
 */
interface Case {
  /** The golden file's name, without .json. */
  name: string;
  /** Path below /api. `{today}`, `{tomorrow}` and `{holeDay}` are the seed's dates. */
  path: string;
  schema: z.ZodType;
}

const CASES: Case[] = [
  { name: "health", path: "/health", schema: HealthResponse },
  { name: "status", path: "/status", schema: StatusResponse },
  { name: "series-list", path: "/series", schema: SeriesListResponse },
  { name: "tomorrow", path: "/tomorrow", schema: TomorrowResponse },
  {
    name: "price-today",
    path: "/series/price-day-ahead/readings?from={today}&to={today}",
    schema: ReadingsResponse,
  },
  // The edges: where a refactor or another host is most likely to change an answer.
  {
    // No prices and no generation from 12:00 to 16:00: the gap must stay a gap, not zeros.
    name: "price-hole-day",
    path: "/series/price-day-ahead/readings?from={holeDay}&to={holeDay}",
    schema: ReadingsResponse,
  },
  {
    // A week: the API chooses a coarser resolution by itself (downsampling).
    name: "solar-week",
    path: "/series/generation-solar/readings?from={holeDay}&to={today}",
    schema: ReadingsResponse,
  },
  {
    name: "error-range-reversed",
    path: "/series/price-day-ahead/readings?from={today}&to={holeDay}",
    schema: ProblemDetails,
  },
  {
    name: "error-unknown-series",
    path: "/series/no-such-series/readings?from={today}&to={today}",
    schema: ProblemDetails,
  },
];

for (const { name, path, schema } of CASES) {
  test(`GET /api${path} answers as before`, async ({ request, clock }) => {
    const { today, tomorrow, holeDay } = clock.facts;
    const url = path
      .replaceAll("{today}", today)
      .replaceAll("{tomorrow}", tomorrow)
      .replaceAll("{holeDay}", holeDay);

    const response = await request.get(`/api${url}`);

    expect(await snapshotOf(response, schema)).toMatchSnapshot(`${name}.json`);
  });
}
