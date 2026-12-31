import { elapsedSeconds } from '@/lib/format';
import type { CurrentAttendance } from './attendance-api';

export interface TodaySummary {
  workDate: string;
  sessions: number;
  /** Closed time today plus the open session's live time, if it started today. */
  workedSeconds: number;
  /** Live time of the open session (any day), or null if checked out. */
  openElapsedSeconds: number | null;
  /** The open session started on an earlier work date: probably a forgotten check-out (EC-08). */
  openFromEarlierDay: boolean;
}

/**
 * Combines the server's summary (closed sessions only, API spec §3.14) with the live elapsed time of
 * the open session. Pure, so it can be tested without React.
 */
export function summariseToday(current: CurrentAttendance, nowMs: number): TodaySummary {
  const open = current.openSession;
  const openElapsed = open ? elapsedSeconds(open.checkInAt, nowMs) : null;
  const openToday = open !== null && open.workDate === current.today.workDate;

  return {
    workDate: current.today.workDate,
    sessions: current.today.sessions,
    workedSeconds:
      current.today.totalSeconds + (openToday && openElapsed !== null ? openElapsed : 0),
    openElapsedSeconds: openElapsed,
    openFromEarlierDay: open !== null && !openToday,
  };
}
