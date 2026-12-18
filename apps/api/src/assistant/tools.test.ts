import { describe, expect, it, vi } from "vitest";
import type { Point } from "@stromblick/shared";
import { DAY_AHEAD_PRICE_KEY } from "@stromblick/shared";
import { HttpError } from "../errors";
import type { LoadEarliest, LoadLatest } from "../series/load-latest";
import type { LoadReadings } from "../series/load-readings";
import { SMARD_SERIES } from "../smard/catalog";
import { createTools, MAX_LISTED_POINTS, type AssistantTool } from "./tools";

const generationKey = SMARD_SERIES.find((series) => series.kind === "generation")?.key ?? "";

// 2026-11-17 00:00 UTC is 01:00 in Berlin (winter time).
const MIDNIGHT = Date.UTC(2026, 10, 17);
const HOUR = 3_600_000;

function setup(points: Point[] = [], newest: number | null = null, oldest: number | null = null) {
  const readings = vi.fn<LoadReadings>(() => Promise.resolve(points));
  const latest = vi.fn<LoadLatest>(() => Promise.resolve(newest));
  const earliest = vi.fn<LoadEarliest>(() => Promise.resolve(oldest));
  const status = vi.fn(() =>
    Promise.resolve({
      lastSuccessAt: "2026-11-17T10:00:00.000Z",
      lastRun: { status: "SUCCEEDED" as const, finishedAt: "2026-11-17T10:00:00.000Z" },
      latestReadings: { "price-day-ahead": "2026-11-22T22:45:00.000Z", load: null },
    }),
  );
  const tools = createTools({ readings, latest, earliest, status });
  const tool = (name: string): AssistantTool => {
    const found = tools.find((candidate) => candidate.spec.name === name);
    if (!found) throw new Error(`No tool ${name}`);
    return found;
  };
  return { tool, readings, latest, earliest, status };
}

describe("tool specs", () => {
  it("offers exactly three read-only tools, with schemas the model can use", () => {
    const { tool } = setup();
    for (const name of ["list_series", "get_readings", "get_status"]) {
      expect(tool(name).spec.description.length).toBeGreaterThan(10);
      expect(tool(name).spec.parameters).not.toHaveProperty("$schema");
    }
    const parameters = tool("get_readings").spec.parameters as {
      required: string[];
      properties: Record<string, unknown>;
    };
    expect(parameters.required).toEqual(["series", "from", "to"]);
    expect(Object.keys(parameters.properties)).toEqual(["series", "from", "to", "resolution"]);
  });
});

describe("list_series", () => {
  it("lists the series without SMARD's internals", async () => {
    const text = await setup().tool("list_series").run({});
    expect(text).toContain(DAY_AHEAD_PRICE_KEY);
    expect(text).not.toContain("filter");
    expect(text).not.toContain("region");
  });
});

describe("get_readings", () => {
  const args = { series: DAY_AHEAD_PRICE_KEY, from: "2026-11-17", to: "2026-11-17" };

  it("lists the points in Berlin time with a summary; a price has no total", async () => {
    const { tool } = setup([
      [MIDNIGHT, 80],
      [MIDNIGHT + HOUR, 100],
      [MIDNIGHT + 2 * HOUR, 60],
    ]);
    const result = JSON.parse(await tool("get_readings").run(args)) as Record<string, unknown>;

    expect(result).toMatchObject({
      series: DAY_AHEAD_PRICE_KEY,
      unit: "EUR/MWh",
      timeZone: "Europe/Berlin",
      count: 3,
      points: [
        { time: "2026-11-17 01:00", value: 80 },
        { time: "2026-11-17 02:00", value: 100 },
        { time: "2026-11-17 03:00", value: 60 },
      ],
      summary: {
        min: { time: "2026-11-17 03:00", value: 60 },
        max: { time: "2026-11-17 02:00", value: 100 },
        average: 80,
      },
    });
    expect(result.summary).not.toHaveProperty("total");
  });

  it("gives a total for energy", async () => {
    const { tool } = setup([
      [MIDNIGHT, 10],
      [MIDNIGHT + HOUR, 30],
    ]);
    const result = JSON.parse(
      await tool("get_readings").run({ ...args, series: generationKey }),
    ) as { summary: { total: number } };
    expect(result.summary.total).toBe(40);
  });

  it("summarises instead of listing when there are too many points", async () => {
    const many: Point[] = Array.from({ length: MAX_LISTED_POINTS + 1 }, (_, i) => [
      MIDNIGHT + i * HOUR,
      i,
    ]);
    const result = JSON.parse(
      await setup(many)
        .tool("get_readings")
        .run({ ...args, to: "2026-11-24" }),
    ) as Record<string, unknown>;
    expect(result.count).toBe(MAX_LISTED_POINTS + 1);
    expect(result).not.toHaveProperty("points");
    expect(result.note).toMatch(/shorter range/);
    expect(result).toHaveProperty("summary");
  });

  it("handles a range without data", async () => {
    const result = JSON.parse(await setup([]).tool("get_readings").run(args)) as Record<
      string,
      unknown
    >;
    expect(result).toMatchObject({ count: 0, summary: null, points: [] });
  });

  it("names the earliest and the newest reading in Berlin time when the range has no data", async () => {
    // The price series has a hole on the 20th and 21st; the newest reading is the 22nd, 23:45 Berlin.
    const newest = Date.parse("2026-11-22T22:45:00Z");
    // Our data starts on 2 November, 00:00 Berlin.
    const oldest = Date.parse("2026-11-01T23:00:00Z");
    const { tool, latest, earliest } = setup([], newest, oldest);
    const result = JSON.parse(
      await tool("get_readings").run({ ...args, from: "2026-11-20", to: "2026-11-20" }),
    ) as Record<string, unknown>;
    expect(result.earliestReading).toBe("2026-11-02 00:00");
    expect(result.latestReading).toBe("2026-11-22 23:45");
    expect(result.note).toBe(
      "No readings in this range. Our readings of this series start at 2026-11-02 00:00, " +
        "and the newest reading we have is at 2026-11-22 23:45.",
    );
    const request = { seriesId: 4169, region: "DE-LU", native: "quarterhour" };
    expect(latest).toHaveBeenCalledWith(request);
    expect(earliest).toHaveBeenCalledWith(request);
  });

  it("names where the data starts when the range lies before it", async () => {
    const { tool } = setup(
      [],
      Date.parse("2026-11-22T22:45:00Z"),
      Date.parse("2026-11-01T23:00:00Z"),
    );
    const result = JSON.parse(
      await tool("get_readings").run({ ...args, from: "2025-06-01", to: "2025-06-30" }),
    ) as Record<string, unknown>;
    expect(result.earliestReading).toBe("2026-11-02 00:00");
    expect(result.note).toMatch(/start at 2026-11-02 00:00/);
  });

  describe("days without readings", () => {
    // The 16th to 19th and the 22nd have readings; the 20th and 21st have none (a hole at SMARD).
    const weekWithHole = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-22"].map(
      (day): [number, number] => [Date.parse(`${day}T11:00:00Z`), 100],
    );
    const week = { ...args, from: "2026-11-16", to: "2026-11-22" };

    it("names the days of the range that have no readings, and says the summary leaves them out", async () => {
      const result = JSON.parse(await setup(weekWithHole).tool("get_readings").run(week)) as Record<
        string,
        unknown
      >;
      expect(result.daysWithoutData).toEqual(["2026-11-20", "2026-11-21"]);
      expect(result).not.toHaveProperty("moreDaysWithoutData");
      expect(result.note).toBe(
        "The summary covers only the days with readings. No readings on: 2026-11-20, 2026-11-21.",
      );
    });

    it("says nothing about days when every day has readings", async () => {
      const full = weekWithHole.concat([
        [Date.parse("2026-11-20T11:00:00Z"), 100],
        [Date.parse("2026-11-21T11:00:00Z"), 100],
      ]);
      const result = JSON.parse(await setup(full).tool("get_readings").run(week)) as Record<
        string,
        unknown
      >;
      expect(result).not.toHaveProperty("daysWithoutData");
      expect(result.note).toBeUndefined();
    });

    it("counts the days beyond the 31 it lists", async () => {
      const result = JSON.parse(
        await setup([[Date.parse("2026-01-01T11:00:00Z"), 1]])
          .tool("get_readings")
          .run({ ...args, from: "2026-01-01", to: "2026-02-20", resolution: "day" }),
      ) as Record<string, unknown>;
      expect((result.daysWithoutData as string[]).length).toBe(31);
      expect(result.moreDaysWithoutData).toBe(19);
      expect(result.note).toMatch(/and 19 more days\.$/);
    });

    it("leaves the day list out when the whole range is empty; the newest reading says it", async () => {
      const result = JSON.parse(await setup([], null).tool("get_readings").run(week)) as Record<
        string,
        unknown
      >;
      expect(result).not.toHaveProperty("daysWithoutData");
    });

    it("keeps the note about too many points next to the note about days", async () => {
      const many = Array.from({ length: 201 }, (_, index): [number, number] => [
        Date.parse("2026-11-16T00:00:00Z") + index * 900_000,
        1,
      ]);
      const result = JSON.parse(
        await setup(many)
          .tool("get_readings")
          .run({ ...args, from: "2026-11-16", to: "2026-11-20" }),
      ) as Record<string, unknown>;
      expect(result.note).toMatch(/^Too many points to list \(201\)/);
      expect(result.note).toMatch(/No readings on: 2026-11-19, 2026-11-20\.$/);
    });
  });

  it("says so when the series has no readings at all", async () => {
    const result = JSON.parse(await setup([], null).tool("get_readings").run(args)) as Record<
      string,
      unknown
    >;
    expect(result.earliestReading).toBeNull();
    expect(result.latestReading).toBeNull();
    expect(result.note).toMatch(/no readings at all/);
  });

  it("does not look up the earliest or newest reading when the range has data", async () => {
    const { tool, latest, earliest } = setup([[MIDNIGHT, 80]], Date.parse("2026-11-22T22:45:00Z"));
    const result = JSON.parse(await tool("get_readings").run(args)) as Record<string, unknown>;
    expect(result).not.toHaveProperty("latestReading");
    expect(result).not.toHaveProperty("earliestReading");
    expect(latest).not.toHaveBeenCalled();
    expect(earliest).not.toHaveBeenCalled();
  });

  it("rejects bad arguments with a readable HttpError and never reads the database", async () => {
    const { tool, readings } = setup();
    const run = tool("get_readings").run;
    await expect(run({ series: DAY_AHEAD_PRICE_KEY })).rejects.toMatchObject({ status: 400 });
    await expect(run({ ...args, from: "17.11.2026" })).rejects.toBeInstanceOf(HttpError);
    await expect(run({ ...args, from: "2026-11-18" })).rejects.toMatchObject({ status: 400 });
    await expect(run({ ...args, series: "nope" })).rejects.toMatchObject({ status: 404 });
    await expect(run({ ...args, from: "2025-01-01" })).rejects.toMatchObject({ status: 400 });
    expect(readings).not.toHaveBeenCalled();
  });
});

describe("get_status", () => {
  it("returns the times in Berlin time, not UTC, and names the time zone", async () => {
    const result = JSON.parse(await setup().tool("get_status").run({})) as Record<string, unknown>;
    expect(result).toEqual({
      timeZone: "Europe/Berlin",
      lastSuccessAt: "2026-11-17 11:00",
      lastRun: { status: "SUCCEEDED", finishedAt: "2026-11-17 11:00" },
      // A series with no readings stays null; the others are in Berlin time too.
      latestReadings: { "price-day-ahead": "2026-11-22 23:45", load: null },
    });
  });

  it("uses summer time in summer", async () => {
    const status = () =>
      Promise.resolve({
        lastSuccessAt: "2026-07-01T10:00:00.000Z",
        lastRun: null,
        latestReadings: {},
      });
    const tools = createTools({
      readings: () => Promise.resolve([]),
      latest: () => Promise.resolve(null),
      earliest: () => Promise.resolve(null),
      status,
    });
    const run = tools.find((t) => t.spec.name === "get_status")?.run;
    const result = JSON.parse((await run?.({})) ?? "{}") as Record<string, unknown>;
    expect(result.lastSuccessAt).toBe("2026-07-01 12:00");
    expect(result.lastRun).toBeNull();
  });

  it("keeps null before the first ingest", async () => {
    const status = () =>
      Promise.resolve({ lastSuccessAt: null, lastRun: null, latestReadings: {} });
    const tools = createTools({
      readings: () => Promise.resolve([]),
      latest: () => Promise.resolve(null),
      earliest: () => Promise.resolve(null),
      status,
    });
    const run = tools.find((t) => t.spec.name === "get_status")?.run;
    const result = JSON.parse((await run?.({})) ?? "{}") as Record<string, unknown>;
    expect(result.lastSuccessAt).toBeNull();
    expect(result.lastRun).toBeNull();
  });
});
