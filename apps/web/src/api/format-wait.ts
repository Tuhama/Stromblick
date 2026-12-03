/**
 * A wait as the reader's language says it: "in 40 seconds", "in 3 minutes", "in 2 hours". It rounds
 * up, so the visitor never comes back too early. The assistant's shared limit can ask for a whole
 * day, which "in 86000 seconds" would not make readable.
 */
export function formatWait(seconds: number, locale: string): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  if (seconds < 60) return format.format(Math.ceil(seconds), "second");
  if (seconds < 3600) return format.format(Math.ceil(seconds / 60), "minute");
  return format.format(Math.ceil(seconds / 3600), "hour");
}
