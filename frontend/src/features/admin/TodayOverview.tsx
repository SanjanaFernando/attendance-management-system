'use client';

import { Coffee, RefreshCw, UserCheck, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useConfirmDialog } from '@/components/app/ConfirmationDialog';
import { EmptyState } from '@/components/app/EmptyState';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { LoadingState } from '@/components/app/LoadingState';
import { StatCard, StatGrid } from '@/components/app/StatCard';
import { StatusBadge } from '@/components/app/StatusBadge';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { isApiError } from '@/lib/api-client';
import { useNow } from '@/lib/clock';
import { APP_TIMEZONE } from '@/lib/config';
import { todayIn } from '@/lib/dates';
import { errorMessage } from '@/lib/error-message';
import { elapsedSeconds, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useApiResource } from '@/lib/use-api-resource';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import { forceCloseSession, getTodayOverview, type TodayOverview as Overview } from './admin-api';

type Row = Overview['currentlyCheckedIn'][number];

/**
 * Live overview for admins (FR-REP-02): who is checked in right now, how many attended today, and a
 * force-close action for forgotten check-outs (FR-ATT-07). The close time is always the server's.
 * `extraStat` adds a StatCard from another request (e.g. the employee total) to the same row.
 */
export function TodayOverview({ extraStat }: { extraStat?: React.ReactNode }) {
  const { api } = useAuth();
  const overview = useApiResource('reports:today', (signal) => getTodayOverview(api, signal));
  // Employees check in and out from their own devices; keep the list current.
  useAutoRefresh(overview.reload);
  const [confirm, confirmDialog] = useConfirmDialog();
  const [closing, setClosing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );

  async function forceClose(row: Row) {
    if (closing) return;
    const ok = await confirm({
      title: `Close ${row.employee.fullName}'s session?`,
      description:
        'It will end at the current time and be marked as closed by an admin. The employee can check in again afterwards.',
      confirmLabel: 'Force close',
      destructive: true,
    });
    if (!ok) return;

    setClosing(row.sessionId);
    setNotice(null);
    try {
      const closed = await forceCloseSession(api, row.sessionId);
      setNotice({
        tone: 'success',
        text: `Closed ${row.employee.fullName}'s session after ${formatDuration(closed.durationSeconds ?? 0)}.`,
      });
    } catch (err) {
      setNotice({
        tone: isApiError(err) && err.code === 'NO_OPEN_SESSION' ? 'info' : 'error',
        text: errorMessage(err, {
          NO_OPEN_SESSION: `${row.employee.fullName} had already checked out. Showing the latest status.`,
          NOT_FOUND: 'That session no longer exists. Showing the latest status.',
        }),
      });
    } finally {
      setClosing(null);
      overview.reload();
    }
  }

  const data = overview.data;

  return (
    <section aria-labelledby="today-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="today-heading" className="text-base font-semibold text-foreground">
            Team today
          </h2>
          <p className="text-sm text-muted-foreground">
            {data ? formatWorkDate(data.workDate) : 'Live attendance across the company'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={overview.reload} disabled={overview.loading}>
          <RefreshCw aria-hidden="true" className={cn(overview.loading && 'animate-spin')} />
          {overview.loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>

      {overview.error !== undefined && <Alert tone="error">{errorMessage(overview.error)}</Alert>}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {!data ? (
        overview.loading && (
          <LoadingState>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-[92px] rounded-xl" />
              ))}
            </div>
          </LoadingState>
        )
      ) : (
        <>
          <StatGrid className={cn(!extraStat && 'lg:grid-cols-3')}>
            <StatCard
              label="Checked in now"
              value={data.currentlyCheckedIn.length}
              icon={UserCheck}
              tone="green"
            />
            <StatCard
              label="Attended today"
              value={data.attendedToday}
              icon={UserRound}
              tone="teal"
            />
            <StatCard
              label="Active employees"
              value={data.activeEmployees}
              icon={Users}
              tone="blue"
            />
            {extraStat}
          </StatGrid>

          <Card className="gap-0 py-0">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
              <h3 className="text-sm font-semibold text-foreground">On the clock</h3>
              <StatusBadge tone={data.currentlyCheckedIn.length > 0 ? 'success' : 'neutral'} dot>
                {data.currentlyCheckedIn.length} checked in
              </StatusBadge>
            </div>
            {data.currentlyCheckedIn.length === 0 ? (
              <EmptyState icon={Coffee} title="Nobody is checked in right now." className="py-8" />
            ) : (
              <ul className="divide-y" aria-label="Currently checked in">
                {data.currentlyCheckedIn.map((row) => (
                  <CheckedInItem
                    key={row.sessionId}
                    row={row}
                    today={data.workDate}
                    busy={closing === row.sessionId}
                    disabled={closing !== null}
                    onForceClose={() => void forceClose(row)}
                  />
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
      {confirmDialog}
    </section>
  );
}

function CheckedInItem({
  row,
  today,
  busy,
  disabled,
  onForceClose,
}: {
  row: Row;
  today: string;
  busy: boolean;
  disabled: boolean;
  onForceClose: () => void;
}) {
  const now = useNow();
  // The session's work date (company timezone), to point out forgotten check-outs from earlier days.
  const startedOn = todayIn(APP_TIMEZONE, new Date(row.checkInAt));
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 transition-colors hover:bg-muted/40">
      <InitialsAvatar name={row.employee.fullName} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/admin/employees/${row.employee.id}`}
            className="font-medium text-foreground hover:text-primary hover:underline"
          >
            {row.employee.fullName}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">
            {row.employee.employeeCode}
          </span>
          {row.exceedsMaxDuration && <StatusBadge tone="danger">Open too long</StatusBadge>}
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          since {formatTime(row.checkInAt, APP_TIMEZONE)}
          {startedOn !== today && ` on ${formatWorkDate(startedOn)}`}
          {now > 0 && ` · ${formatDuration(elapsedSeconds(row.checkInAt, now))}`}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onForceClose}
        disabled={disabled}
        className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
      >
        {busy ? 'Closing…' : 'Force close'}
      </Button>
    </li>
  );
}
