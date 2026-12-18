import { DAY, HOUR } from "@stromblick/shared";
import { describe, expect, it } from "vitest";
import { axisTicks, axisTier, tickLabel, timeAxis } from "./time-axis";

// 13 November, 23:00 UTC is midnight in Berlin.
const MIDNIGHT = Date.parse("2026-11-13T23:00:00Z");
const every = (start: number, step: number, count: number) =>
  Array.from({ length: count }, (_, i) => start + i * step);

describe("axisTier", () => {
  it("chooses by how much time the chart covers", () => {
    expect(axisTier(MIDNIGHT, MIDNIGHT + DAY)).toBe("hours");
    expect(axisTier(MIDNIGHT, MIDNIGHT + 7 * DAY)).toBe("days");
    expect(axisTier(MIDNIGHT, MIDNIGHT + 30 * DAY)).toBe("weeks");
    expect(axisTier(MIDNIGHT, MIDNIGHT + 365 * DAY)).toBe("months");
  });
});

describe("axisTicks", () => {
  it("picks every fourth full hour on the Berlin clock for a day", () => {
    const day = every(MIDNIGHT, 900_000, 96);
    expect(axisTicks(day)).toEqual([0, 4, 8, 12, 16, 20].map((hour) => MIDNIGHT + hour * HOUR));
  });

  it("picks the first point of each Berlin day for a week", () => {
    const week = every(MIDNIGHT, HOUR, 7 * 24);
    expect(axisTicks(week)).toEqual(every(MIDNIGHT, DAY, 7));
  });

  it("picks the first point of each Berlin Monday for a month", () => {
    // 14 November 2026 is a Saturday: the Mondays are the 16th, 23rd and 30th, and 7 December.
    const month = every(MIDNIGHT, HOUR, 30 * 24);
    expect(axisTicks(month)).toEqual([2, 9, 16, 23].map((days) => MIDNIGHT + days * DAY));
  });

  it("picks the first point of each Berlin month for a year", () => {
    const year = every(Date.parse("2025-12-31T23:00:00Z"), HOUR, 365 * 24);
    expect(axisTicks(year)).toHaveLength(12);
    expect(axisTicks(year)[0]).toBe(Date.parse("2025-12-31T23:00:00Z"));
  });

  it("has no ticks without times", () => {
    expect(axisTicks([])).toEqual([]);
  });
});

describe("tickLabel", () => {
  it("writes labels in the style of the tier and the reader's language", () => {
    const time = Date.parse("2026-11-14T10:00:00Z");
    expect(tickLabel(time, "hours", "en")).toBe("11:00");
    expect(tickLabel(time, "days", "en")).toBe("Nov 14");
    expect(tickLabel(time, "days", "de")).toBe("14. Nov.");
    expect(tickLabel(time, "weeks", "en")).toBe("Nov 14");
    expect(tickLabel(time, "months", "en")).toBe("Nov");
    expect(tickLabel(time, "months", "de")).toBe("Nov");
  });
});

describe("timeAxis over the whole day", () => {
  const colors = { line: "#000", text: "#111", grid: "#222", background: "#fff", series: [] };
  // 18 March 2026, 00:00 to 10:00 Berlin (winter time): the data ends in the morning.
  const midnight = Date.parse("2026-03-17T23:00:00Z");
  const morning = Array.from({ length: 11 }, (_, index) => midnight + index * HOUR);

  it("runs from 00:00 to 24:00 of the data's day, however early the data ends", () => {
    const axis = timeAxis({ times: morning, language: "en", colors, wholeDay: true });
    expect(axis).toMatchObject({ type: "time", min: midnight, max: midnight + DAY });
  });

  it("labels every fourth hour of the whole day, not only of the data", () => {
    const axis = timeAxis({ times: morning, language: "en", colors, wholeDay: true });
    const ticks = (axis as { axisLabel: { customValues: number[] } }).axisLabel.customValues;
    expect(ticks).toEqual([0, 4, 8, 12, 16, 20].map((hour) => midnight + hour * HOUR));
  });

  it("follows the data without the option", () => {
    const axis = timeAxis({ times: morning, language: "en", colors });
    expect(axis).not.toHaveProperty("min");
    expect(axis).not.toHaveProperty("max");
  });
});
