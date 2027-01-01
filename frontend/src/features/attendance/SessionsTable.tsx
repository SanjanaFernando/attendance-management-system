'use client';

import { CalendarX2 } from 'lucide-react';
import Link from 'next/link';
import { Fragment } from 'react';
import { EmptyState } from '@/components/app/EmptyState';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useNow } from '@/lib/clock';
import { APP_TIMEZONE } from '@/lib/config';
import { elapsedSeconds, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import type { AttendanceSessionDTO, EmployeeRefDTO } from '@/lib/types';
import { SessionStatusBadge } from './SessionStatusBadge';

/** Duration cell: stored duration when closed, live elapsed time (from the server's check-in) while open. */
function DurationCell({ session }: { session: AttendanceSessionDTO }) {
  const now = useNow();
  if (session.durationSeconds !== null) return <>{formatDuration(session.durationSeconds)}</>;
  return (
    <span className="text-success-text">
      {formatDuration(elapsedSeconds(session.checkInAt, now))}
    </span>
  );
}

/**
 * Sessions table. Admin lists pass sessions with an `employee` reference to show who it belongs to.
 * With `showDate`, rows are grouped under a header per work date (lists are sorted by date, newest
 * first). There are no per-day subtotals: a day can continue on the next page, so they could be wrong.
 */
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
    return <EmptyState icon={CalendarX2} title={emptyText} />;
  }
  const columns = showEmployee ? 5 : 4;

  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {showEmployee && <TableHead>Employee</TableHead>}
          <TableHead>Check-in</TableHead>
          <TableHead>Check-out</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sessions.map((s, i) => {
          const newDay = showDate && s.workDate !== sessions[i - 1]?.workDate;
          return (
            <Fragment key={s.id}>
              {newDay && (
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead
                    colSpan={columns}
                    scope="colgroup"
                    className="h-8 text-xs font-semibold text-foreground"
                  >
                    {formatWorkDate(s.workDate)}
                  </TableHead>
                </TableRow>
              )}
              <TableRow>
                {showEmployee && (
                  <TableCell>
                    {s.employee ? (
                      <div className="flex items-center gap-2.5">
                        <InitialsAvatar name={s.employee.fullName} size="sm" />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/employees/${s.employee.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {s.employee.fullName}
                          </Link>
                          <p className="font-mono text-xs text-muted-foreground">
                            {s.employee.employeeCode}
                            {s.employee.status === 'INACTIVE' && ' · inactive'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                )}
                <TableCell className="tabular-nums">
                  {formatTime(s.checkInAt, APP_TIMEZONE)}
                </TableCell>
                <TableCell className="tabular-nums">
                  {s.checkOutAt ? formatTime(s.checkOutAt, APP_TIMEZONE) : '—'}
                </TableCell>
                <TableCell className="font-medium tabular-nums">
                  <DurationCell session={s} />
                </TableCell>
                <TableCell>
                  <SessionStatusBadge session={s} />
                </TableCell>
              </TableRow>
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
