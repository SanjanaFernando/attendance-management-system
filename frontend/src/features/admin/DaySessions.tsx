'use client';

import { Alert } from '@/components/Alert';
import { LoadingState } from '@/components/app/LoadingState';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { SessionStatusBadge } from '@/features/attendance/SessionStatusBadge';
import { APP_TIMEZONE } from '@/lib/config';
import { errorMessage } from '@/lib/error-message';
import { formatDuration, formatTime } from '@/lib/format';
import { useApiResource } from '@/lib/use-api-resource';
import { listAllSessions } from './admin-api';

/** The API's largest page; one employee never has this many sessions on one day. */
const MAX = 100;

/**
 * One employee's sessions on one work date, for an expanded report row. Fetched only when the row is
 * opened, with the existing admin list endpoint (GET /attendance, API spec §3.16).
 */
export function DaySessions({ employeeId, workDate }: { employeeId: string; workDate: string }) {
  const { api } = useAuth();
  const day = useApiResource(`day:${employeeId}:${workDate}`, (signal) =>
    listAllSessions(api, { employeeId, from: workDate, to: workDate, limit: MAX }, signal),
  );

  if (day.error !== undefined) {
    return <Alert tone="error">{errorMessage(day.error)}</Alert>;
  }
  if (!day.data) {
    return (
      <LoadingState label="Loading sessions…" className="space-y-2">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-4 w-52" />
      </LoadingState>
    );
  }
  if (day.data.data.length === 0) {
    return <p className="text-sm text-muted-foreground">No sessions on this day any more.</p>;
  }

  // The API sorts newest first; within one day, time order reads better.
  const sessions = [...day.data.data].reverse();
  return (
    <ol className="space-y-1.5" aria-label="Sessions">
      {sessions.map((s, i) => (
        <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="w-16 text-xs text-muted-foreground">Session {i + 1}</span>
          <span className="min-w-28 tabular-nums">
            {s.checkOutAt
              ? `${formatTime(s.checkInAt, APP_TIMEZONE)} – ${formatTime(s.checkOutAt, APP_TIMEZONE)}`
              : `since ${formatTime(s.checkInAt, APP_TIMEZONE)}`}
          </span>
          <span className="w-16 font-medium tabular-nums">
            {s.durationSeconds !== null ? formatDuration(s.durationSeconds) : '—'}
          </span>
          <SessionStatusBadge session={s} />
        </li>
      ))}
    </ol>
  );
}
