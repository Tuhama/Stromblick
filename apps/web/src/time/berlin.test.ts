import { describe, expect, it } from "vitest";
import {
  berlinMidnight,
  berlinZoneName,
  formatClock,
  formatDate,
  formatDateTime,
  todayInBerlin,
} from "./berlin";

describe("todayInBerlin", () => {
  it("is already the next day in Berlin late in the UTC evening", () => {
    expect(todayInBerlin(new Date("2026-11-14T23:30:00Z"))).toBe("2026-11-15");
  });

  it("follows summer time", () => {
    expect(todayInBerlin(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(todayInBerlin(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });
});

describe("formatClock", () => {
  it("shows Berlin time on the 24-hour clock", () => {
    expect(formatClock(Date.parse("2026-11-14T17:15:00Z"))).toBe("18:15");
    expect(formatClock(Date.parse("2026-11-13T23:00:00Z"))).toBe("00:00");
  });
});

describe("formatDateTime", () => {
  it("writes the date in the reader's language and the Berlin time on the 24-hour clock", () => {
    const moment = new Date("2026-11-10T19:00:05Z");
    expect(formatDateTime(moment, "de")).toBe("10.11.2026, 20:00");
    expect(formatDateTime(moment, "en")).toBe("Nov 10, 2026, 20:00");
  });
});

describe("formatDate", () => {
  it("writes the Berlin date, with the year, in the reader's language", () => {
    // 23:30 UTC is already the next day in Berlin.
    const moment = new Date("2026-11-10T23:30:00Z");
    expect(formatDate(moment, "de")).toBe("11.11.2026");
    expect(formatDate(moment, "en")).toBe("Nov 11, 2026");
  });
});

describe("berlinZoneName", () => {
  it("names winter and summer time in the reader's language", () => {
    const winter = new Date("2026-11-14T10:00:00Z");
    const summer = new Date("2026-07-14T10:00:00Z");
    expect(berlinZoneName(winter, "en")).toBe("CET");
    expect(berlinZoneName(summer, "en")).toBe("CEST");
    expect(berlinZoneName(winter, "de")).toBe("MEZ");
    expect(berlinZoneName(summer, "de")).toBe("MESZ");
  });
});

describe("berlinMidnight", () => {
  it("is 23:00 UTC the evening before in winter", () => {
    expect(berlinMidnight("2026-03-18")).toBe(Date.parse("2026-03-17T23:00:00Z"));
  });

  it("is 22:00 UTC the evening before in summer", () => {
    expect(berlinMidnight("2026-07-01")).toBe(Date.parse("2026-06-30T22:00:00Z"));
  });

  it("is right on the days the clocks change", () => {
    // The clocks go forward at 02:00 on 29 March and back at 03:00 on 25 October 2026.
    expect(berlinMidnight("2026-03-29")).toBe(Date.parse("2026-03-28T23:00:00Z"));
    expect(berlinMidnight("2026-03-30")).toBe(Date.parse("2026-03-29T22:00:00Z"));
    expect(berlinMidnight("2026-10-25")).toBe(Date.parse("2026-10-24T22:00:00Z"));
    expect(berlinMidnight("2026-10-26")).toBe(Date.parse("2026-10-25T23:00:00Z"));
  });
});
