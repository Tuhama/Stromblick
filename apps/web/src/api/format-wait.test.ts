import { describe, expect, it } from "vitest";
import { formatWait } from "./format-wait";

describe("formatWait", () => {
  it.each([
    [1, "in 1 second"],
    [40, "in 40 seconds"],
    [59, "in 59 seconds"],
    [60, "in 1 minute"],
    [61, "in 2 minutes"],
    [150, "in 3 minutes"],
    [3600, "in 1 hour"],
    [5400, "in 2 hours"],
    [86_340, "in 24 hours"],
  ])("says %i seconds in English as %s", (seconds, expected) => {
    expect(formatWait(seconds, "en")).toBe(expected);
  });

  it.each([
    [40, "in 40 Sekunden"],
    [150, "in 3 Minuten"],
    [7200, "in 2 Stunden"],
  ])("says %i seconds in German as %s", (seconds, expected) => {
    expect(formatWait(seconds, "de")).toBe(expected);
  });
});
