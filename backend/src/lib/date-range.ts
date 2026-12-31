import { AppError } from './errors.js';
import { calendarDateToUtc } from './validation.js';

/** Longest allowed range, inclusive (EC-17, security design T4). */
export const MAX_RANGE_DAYS = 366;
/** Default range for history lists: the last 30 days, ending today (API spec §3.15). */
export const DEFAULT_RANGE_DAYS = 30;

const DAY_MS = 86_400_000;

/** Adds whole days to a "YYYY-MM-DD" work date. Pure calendar arithmetic, no timezone involved. */
export function addDays(date: string, days: number): string {
  return new Date(calendarDateToUtc(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Number of calendar days from `from` to `to`, counting both ends. */
export function daysInclusive(from: string, to: string): number {
  return (
    Math.round((calendarDateToUtc(to).getTime() - calendarDateToUtc(from).getTime()) / DAY_MS) + 1
  );
}

export interface DateRange {
  from: string;
  to: string;
}

/**
 * Resolves an optional from/to pair (already validated as real calendar dates) into a concrete range:
 * - to defaults to `today`; from defaults to DEFAULT_RANGE_DAYS days ending at `to`
 * - from must not be after to, and the range may span at most MAX_RANGE_DAYS days
 * Violations are 400 VALIDATION_ERROR with query paths, like any other invalid input.
 */
export function resolveDateRange(input: Partial<DateRange>, today: string): DateRange {
  const to = input.to ?? today;
  const from = input.from ?? addDays(to, -(DEFAULT_RANGE_DAYS - 1));

  if (from > to) {
    throw new AppError('VALIDATION_ERROR', undefined, [
      { path: 'query.from', message: 'must not be after to' },
    ]);
  }
  if (daysInclusive(from, to) > MAX_RANGE_DAYS) {
    throw new AppError('VALIDATION_ERROR', undefined, [
      { path: 'query.to', message: `range must not exceed ${MAX_RANGE_DAYS} days` },
    ]);
  }
  return { from, to };
}
