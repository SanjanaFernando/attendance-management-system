/** Today's calendar date ("YYYY-MM-DD") in the given timezone, e.g. the company's work date. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts: Record<string, string> = {};
  for (const { type, value } of new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)) {
    parts[type] = value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** First day of the month of a "YYYY-MM-DD" date. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Last day of the month of a "YYYY-MM-DD" (or "YYYY-MM") date, e.g. "2028-02-29". */
export function monthEnd(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  // Day 0 of the next month is the last day of this one (UTC, so no timezone shift).
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

/** "YYYY-MM" moved by `delta` months, e.g. addMonths("2027-01", -1) → "2026-12". */
export function addMonths(yearMonth: string, delta: number): string {
  const d = new Date(
    Date.UTC(Number(yearMonth.slice(0, 4)), Number(yearMonth.slice(5, 7)) - 1 + delta, 1),
  );
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * The report range for a month: its first day to its last day, or to `today` for the current month
 * (the rest of the month has not happened yet).
 */
export function monthRange(yearMonth: string, today: string): { from: string; to: string } {
  const end = monthEnd(yearMonth);
  return { from: `${yearMonth}-01`, to: end > today ? today : end };
}
