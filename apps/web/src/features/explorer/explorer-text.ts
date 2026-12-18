import type { Resolution } from "@stromblick/shared";
import type { Gap } from "../../charts/gaps";
import { berlinDay, formatClock, formatDate, formatDateTime } from "../../time/berlin";

/** A range of Berlin calendar days for the reader: "Nov 14, 2026" for one day, else "Nov 8 – Nov 14, 2026". */
export function formatPeriod(from: string, to: string, language: string): string {
  // Noon UTC is early afternoon in Berlin in every season, so it is the same calendar day there.
  const first = formatDate(Date.parse(`${from}T12:00:00Z`), language);
  const last = formatDate(Date.parse(`${to}T12:00:00Z`), language);
  return from === to ? first : `${first} – ${last}`;
}

/** Whether a reading covers a whole day, so its time of day means nothing. */
export function isDaily(resolution: Resolution): boolean {
  return resolution === "day";
}

/** How many holes the note names one by one; the rest are counted. */
export const MAX_LISTED_GAPS = 3;

/**
 * One hole for the reader. Daily readings: the missing days ("Mar 12, 2026" or "Mar 12, 2026 –
 * Mar 13, 2026"). Shorter ones: from the first missing interval to where the data starts again,
 * with the date once when both ends fall on the same day ("Mar 12, 2026, 12:00 – 16:00").
 */
export function formatGap(gap: Gap, resolution: Resolution, language: string): string {
  if (isDaily(resolution)) {
    // The last missing day is the day before the readings start again.
    const lastMissing = Date.parse(`${berlinDay(gap.to - 1)}T12:00:00Z`);
    const first = formatDate(gap.from, language);
    const last = formatDate(lastMissing, language);
    return first === last ? first : `${first} – ${last}`;
  }
  const sameDay = berlinDay(gap.from) === berlinDay(gap.to);
  const end = sameDay ? formatClock(gap.to) : formatDateTime(gap.to, language);
  return `${formatDateTime(gap.from, language)} – ${end}`;
}
