const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Format a calendar YYYY-MM-DD without treating it as UTC midnight.
 * Noon UTC keeps the same calendar day in every IANA offset.
 */
export function formatDueDate(
  dueDate: string | null,
  timeZone: string,
  locale = "en-US",
): string | null {
  if (!dueDate) {
    return null;
  }
  const match = CALENDAR_DATE.exec(dueDate);
  if (!match) {
    return dueDate;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcNoon = Date.UTC(year, month - 1, day, 12, 0, 0);
  return new Intl.DateTimeFormat(locale, {
    timeZone: timeZone || "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(utcNoon));
}

/** Today's calendar date in the user's timezone as YYYY-MM-DD. */
export function todayCalendarDate(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}
