'use client';

import { APP_TIMEZONE } from '@/lib/config';
import { useNow } from '@/lib/clock';
import { elapsedSeconds, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import Link from 'next/link';
import type { AttendanceSessionDTO, EmployeeRefDTO } from '@/lib/types';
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

/** Sessions table. Admin lists pass sessions with an `employee` reference to show who it belongs to. */
export function SessionsTable({
  sessions,
  showDate = true,
  emptyText = 'No sessions.',
}: {
  sessions: (AttendanceSessionDTO & { employee?: EmployeeRefDTO })[];
  showDate?: boolean;
  emptyText?: string;
}) {
  const showEmployee = sessions.some((s) => s.employee);
  if (sessions.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            {showDate && <th className="py-2 pr-4">Date</th>}
            {showEmployee && <th className="py-2 pr-4">Employee</th>}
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
              {showEmployee && (
                <td className="py-2 pr-4">
                  {s.employee ? (
                    <Link
                      href={`/admin/employees/${s.employee.id}`}
                      className="font-medium text-slate-900 hover:text-amber-700"
                    >
                      {s.employee.fullName}
                    </Link>
                  ) : (
                    '—'
                  )}
                  {s.employee && (
                    <span className="ml-2 font-mono text-xs text-slate-500">
                      {s.employee.employeeCode}
                      {s.employee.status === 'INACTIVE' && ' · inactive'}
                    </span>
                  )}
                </td>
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
