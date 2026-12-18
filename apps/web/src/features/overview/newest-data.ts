import { DAY_AHEAD_PRICE_KEY } from "@stromblick/shared";
import { berlinDay, berlinZoneName, formatDateTime } from "../../time/berlin";

/** The newest reading of the data the overview shows, as milliseconds since the epoch; null when unknown. */
export interface NewestData {
  prices: number | null;
  generation: number | null;
}

function parse(time: string | null | undefined): number | null {
  if (time === null || time === undefined) return null;
  const moment = Date.parse(time);
  return Number.isNaN(moment) ? null : moment;
}

/**
 * The newest price, and the newest generation figure. Generation is several series; the page shows
 * it as complete up to the time every series has reached, so the oldest of their newest readings.
 * `latestReadings` is what /status sends: the start of the newest reading of each series, by key.
 */
export function newestData(latestReadings: Readonly<Record<string, string | null>>): NewestData {
  const times = Object.entries(latestReadings)
    .filter(([key]) => key.startsWith("generation-"))
    .map(([, time]) => parse(time));
  const known = times.filter((time): time is number => time !== null);
  // One series without any reading means generation is not complete at any time.
  const complete = times.length > 0 && known.length === times.length;
  return {
    prices: parse(latestReadings[DAY_AHEAD_PRICE_KEY]),
    generation: complete ? Math.min(...known) : null,
  };
}

/** A moment for the reader, in German time with its zone name: "Nov 22, 2026, 23:45 CET". */
export function formatMoment(moment: number, language: string): string {
  return `${formatDateTime(moment, language)} ${berlinZoneName(moment, language)}`;
}

/**
 * The day to show instead of today, when today has nothing: the day of the newest reading, if that
 * is before today. Null when today has data, when the newest reading is unknown, or when it is today
 * or later (prices for tomorrow are out, but today's are missing: an older day wouldn't help).
 */
export function fallbackDay(
  todayIsEmpty: boolean,
  newest: number | null,
  today: string,
): string | null {
  if (!todayIsEmpty || newest === null) return null;
  const day = berlinDay(newest);
  return day < today ? day : null;
}
