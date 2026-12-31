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
