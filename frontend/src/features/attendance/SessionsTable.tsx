'use client';

import { APP_TIMEZONE } from '@/lib/config';
import { useNow } from '@/lib/clock';
import { elapsedSeconds, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import type { AttendanceSessionDTO } from '@/lib/types';
import { SessionStatusBadge } from './SessionStatusBadge';

/** Duration cell: stored duration when closed, live elapsed time while open. */
function DurationCell({ session }: { session: AttendanceSessionDTO }) {
  const now = useNow();
  if (session.durationSeconds !== null) return <>{formatDuration(session.durationSeconds)}</>;
  return (
    <span className="text-emerald-700">
      {formatDuration(elapsedSeconds(session.checkInAt, now))}
    </span>
  );
}

export function SessionsTable({
  sessions,
  showDate = true,
  emptyText = 'No sessions.',
}: {
  sessions: AttendanceSessionDTO[];
  showDate?: boolean;
  emptyText?: string;
}) {
  if (sessions.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            {showDate && <th className="py-2 pr-4">Date</th>}
            <th className="py-2 pr-4">Check-in</th>
            <th className="py-2 pr-4">Check-out</th>
            <th className="py-2 pr-4">Duration</th>
            <th className="py-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sessions.map((s) => (
            <tr key={s.id} className="text-slate-700">
              {showDate && (
                <td className="whitespace-nowrap py-2 pr-4">{formatWorkDate(s.workDate)}</td>
              )}
              <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                {formatTime(s.checkInAt, APP_TIMEZONE)}
              </td>
              <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                {s.checkOutAt ? formatTime(s.checkOutAt, APP_TIMEZONE) : '—'}
              </td>
              <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                <DurationCell session={s} />
              </td>
              <td className="py-2">
                <SessionStatusBadge session={s} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
