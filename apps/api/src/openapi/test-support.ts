import { pino } from "pino";
import { createApp } from "../app";
import type { LoadReadings } from "../series/load-readings";

/** The same app as in production, with the database replaced by stubs. */
export function testApp(readings: LoadReadings = () => Promise.resolve([])) {
  return createApp({
    logger: pino({ level: "silent" }),
    corsOrigins: [],
    checkDatabase: () => Promise.resolve(),
    ingest: { secret: "x".repeat(32), run: () => Promise.reject(new Error("not used")) },
    readings,
    status: () =>
      Promise.resolve({
        lastSuccessAt: "2026-11-10T20:00:04.512Z",
        lastRun: { status: "SUCCEEDED", finishedAt: "2026-11-10T20:00:04.512Z" },
        latestReadings: { "price-day-ahead": "2026-11-10T22:45:00.000Z", load: null },
      }),
    now: () => new Date("2026-11-23T12:00:00Z"),
  });
}
