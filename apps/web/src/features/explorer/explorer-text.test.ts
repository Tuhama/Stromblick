import { describe, expect, it } from "vitest";
import { formatGap, formatPeriod, isDaily } from "./explorer-text";

describe("formatPeriod", () => {
  it("names a single day once", () => {
    expect(formatPeriod("2026-11-20", "2026-11-20", "en")).toBe("Nov 20, 2026");
  });

  it("names the first and the last day of a longer range, with the year", () => {
    expect(formatPeriod("2026-11-14", "2026-11-20", "en")).toBe("Nov 14, 2026 – Nov 20, 2026");
    expect(formatPeriod("2025-11-21", "2026-11-20", "de")).toBe("21.11.2025 – 20.11.2026");
  });
});

describe("isDaily", () => {
  it("is true only when one reading is a whole day", () => {
    expect(isDaily("day")).toBe(true);
    expect(isDaily("hour")).toBe(false);
    expect(isDaily("quarterhour")).toBe(false);
  });
});

describe("formatGap", () => {
  // 12 March 2026, 12:00 to 16:00 Berlin (winter time, UTC+1).
  const afternoon = {
    from: Date.parse("2026-03-12T11:00:00Z"),
    to: Date.parse("2026-03-12T15:00:00Z"),
  };

  it("names the date once when the hole lies within one day", () => {
    expect(formatGap(afternoon, "quarterhour", "en")).toBe("Mar 12, 2026, 12:00 – 16:00");
  });

  it("writes both ends in full when the hole runs over midnight", () => {
    const overnight = {
      from: Date.parse("2026-03-12T21:00:00Z"),
      to: Date.parse("2026-03-13T05:00:00Z"),
    };
    expect(formatGap(overnight, "hour", "en")).toBe("Mar 12, 2026, 22:00 – Mar 13, 2026, 06:00");
  });

  it("names the missing days for daily readings", () => {
    // Readings on the 11th and the 14th: the 12th and 13th are missing.
    const days = {
      from: Date.parse("2026-03-11T23:00:00Z"),
      to: Date.parse("2026-03-13T23:00:00Z"),
    };
    expect(formatGap(days, "day", "en")).toBe("Mar 12, 2026 – Mar 13, 2026");
    const oneDay = {
      from: Date.parse("2026-03-11T23:00:00Z"),
      to: Date.parse("2026-03-12T23:00:00Z"),
    };
    expect(formatGap(oneDay, "day", "en")).toBe("Mar 12, 2026");
  });

  it("writes German dates in German", () => {
    expect(formatGap(afternoon, "quarterhour", "de")).toBe("12.03.2026, 12:00 – 16:00");
  });
});
