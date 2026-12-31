const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function timeFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = timeFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
    timeFormatters.set(timeZone, f);
  }
  return f;
}

const workDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "09:02": the time of an ISO instant in the company timezone. */
export function formatTime(iso: string, timeZone: string): string {
  return timeFormatter(timeZone).format(new Date(iso));
}

/** "Mon, 2 Mar 2026" for a "YYYY-MM-DD" work date. A calendar date, so no timezone shift. */
export function formatWorkDate(workDate: string): string {
  return workDateFormatter.format(new Date(`${workDate}T00:00:00.000Z`));
}

/** Worked time, rounded down to the minute: "8h 05m", "45m", or "0m". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/** A running timer: "0:04:09", "12:30:00". */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Whole seconds between an ISO instant and `nowMs`, never negative (client and server clocks may differ). */
export function elapsedSeconds(sinceIso: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(sinceIso)) / 1000));
}
