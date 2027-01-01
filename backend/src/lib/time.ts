const formatters = new Map<string, Intl.DateTimeFormat>();

/** Cached per timezone and shape; `withTime` adds 24-hour hours and minutes. */
function formatterFor(timeZone: string, withTime = false): Intl.DateTimeFormat {
  const key = `${timeZone}|${withTime}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
    });
    formatters.set(key, formatter);
  }
  return formatter;
}

function partsOf(instant: Date, timeZone: string, withTime: boolean): Record<string, string> {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError('received an invalid Date');
  }
  const parts: Record<string, string> = {};
  for (const { type, value } of formatterFor(timeZone, withTime).formatToParts(instant)) {
    parts[type] = value;
  }
  return parts;
}

/**
 * The company calendar date ("YYYY-MM-DD") of an instant in the given IANA timezone (BR-08, ADR-006).
 * A session belongs to the work date of its check-in. Intl handles DST transitions.
 */
export function toWorkDate(instant: Date, timeZone: string): string {
  const parts = partsOf(instant, timeZone, false);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** "YYYY-MM-DD HH:MM" (24-hour) of an instant in the given timezone, e.g. for CSV exports. */
export function toLocalDateTime(instant: Date, timeZone: string): string {
  const parts = partsOf(instant, timeZone, true);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** Whole seconds between two instants (BR-09). Never negative for a valid session. */
export function durationSeconds(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 1000);
}

/**
 * The instant at which the wall clock in `timeZone` shows `date` ("YYYY-MM-DD") at `hour`:`minute`.
 * Used by the demo seeder to place sessions at local office hours. A time skipped by a DST jump
 * resolves to a nearby valid instant. Do not use for anything the client sends (A-06).
 */
export function zonedTimeToInstant(
  date: string,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute);

  const offsetAt = (instantMs: number): number => {
    const p = partsOf(new Date(instantMs), timeZone, true);
    const local = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
    );
    return local - Math.floor(instantMs / 60_000) * 60_000;
  };

  // Two passes: the second corrects the guess when the offset differs across a DST change.
  let guess = wallClockAsUtc - offsetAt(wallClockAsUtc);
  guess = wallClockAsUtc - offsetAt(guess);
  return new Date(guess);
}

/** The calendar date `days` after (or before, if negative) a "YYYY-MM-DD" date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Day of week of a "YYYY-MM-DD" date: 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}
