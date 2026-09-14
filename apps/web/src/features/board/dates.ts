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
