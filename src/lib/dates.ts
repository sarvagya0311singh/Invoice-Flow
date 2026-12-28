// Calendar dates as "2026-12-24" text. They have no time or time zone, so UTC
// is only used here as a neutral calendar to count days with.

const toDate = (date: string) => new Date(`${date}T00:00:00Z`);
const toText = (date: Date) => date.toISOString().slice(0, 10);

/** Returns the date if it is real, from 2000 to 2099. Refuses 2026-02-30. */
export function parseDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) {
    return null;
  }
  const date = toDate(value);
  return !Number.isNaN(date.getTime()) && toText(date) === value ? value : null;
}

export function addDays(date: string, days: number): string {
  const result = toDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return toText(result);
}

/** The Monday of the week that contains this date. */
export function mondayOf(date: string): string {
  const daysSinceMonday = (toDate(date).getUTCDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

const dayFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-12-24" becomes "Thu, 24 Dec, 2026" (Indian English). */
export const formatDate = (date: string) => dayFormat.format(toDate(date));
