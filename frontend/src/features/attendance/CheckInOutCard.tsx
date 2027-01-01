'use client';

import { LoaderCircle, LogIn, LogOut } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';
import { isApiError } from '@/lib/api-client';
import { useNow } from '@/lib/clock';
import { APP_TIMEZONE } from '@/lib/config';
import { errorMessage } from '@/lib/error-message';
import { formatClock, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { checkIn, checkOut, type CurrentAttendance } from './attendance-api';
import { AttendanceStatus } from './AttendanceStatus';
import { summariseToday } from './today-summary';

type Notice = { tone: 'error' | 'info'; text: string } | null;

/**
 * Check-in / check-out (FR-ATT-01/02). The button is disabled while a request is in flight, so a
 * double click cannot send two requests. The server is the source of truth: after any action, and after
 * a 409 (e.g. another tab already acted), the parent reloads the current state. The running time is
 * derived from the server's check-in timestamp, never counted locally.
 */
export function CheckInOutCard({
  current,
  onChanged,
}: {
  current: CurrentAttendance;
  onChanged: () => void;
}) {
  const { api } = useAuth();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const summary = summariseToday(current, now);
  const open = current.openSession;

  async function act() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (open) {
        const closed = await checkOut(api);
        toast.success(
          `Checked out at ${formatTime(closed.checkOutAt ?? closed.checkInAt, APP_TIMEZONE)}`,
          { description: `Session length ${formatDuration(closed.durationSeconds ?? 0)}` },
        );
      } else {
        const started = await checkIn(api);
        toast.success(`Checked in at ${formatTime(started.checkInAt, APP_TIMEZONE)}`);
      }
    } catch (err) {
      if (
        isApiError(err) &&
        (err.code === 'ALREADY_CHECKED_IN' || err.code === 'NO_OPEN_SESSION')
      ) {
        setNotice({
          tone: 'info',
          text:
            err.code === 'ALREADY_CHECKED_IN'
              ? 'You were already checked in (perhaps from another tab). Showing the latest status.'
              : 'Your session was already closed (from another tab, or by an admin). Showing the latest status.',
        });
      } else {
        setNotice({ tone: 'error', text: errorMessage(err) });
      }
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  return (
    <Card
      className={cn(
        'gap-0 overflow-hidden py-0 transition-colors duration-200',
        open && 'border-success/40',
      )}
    >
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <AttendanceStatus checkedIn={Boolean(open)} />
          {open ? (
            <div key="open" className="duration-200 motion-safe:animate-in motion-safe:fade-in-0">
              <p className="mt-2 text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                {formatClock(summary.openElapsedSeconds ?? 0)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                since {formatTime(open.checkInAt, APP_TIMEZONE)}
                {summary.openFromEarlierDay && ` on ${formatWorkDate(open.workDate)}`}
              </p>
            </div>
          ) : (
            <div key="closed" className="duration-200 motion-safe:animate-in motion-safe:fade-in-0">
              <p className="mt-2 text-xl font-semibold tracking-tight text-foreground">
                Ready when you are.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Check in to start recording your working time.
              </p>
            </div>
          )}
        </div>
        <Button
          size="lg"
          variant={open ? 'destructive' : 'success'}
          onClick={act}
          disabled={busy}
          aria-busy={busy}
          className="h-11 w-full px-6 text-[15px] sm:w-auto sm:min-w-44"
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : open ? (
            <LogOut aria-hidden="true" />
          ) : (
            <LogIn aria-hidden="true" />
          )}
          {busy ? (open ? 'Checking out…' : 'Checking in…') : open ? 'Check out' : 'Check in'}
        </Button>
      </div>

      {(summary.openFromEarlierDay || notice) && (
        <div className="space-y-3 px-5 pb-5 sm:px-6">
          {summary.openFromEarlierDay && (
            <Alert tone="warning">
              This session started on {formatWorkDate(open!.workDate)} and is still open. If you
              forgot to check out, check out now. The session will count all the time since it
              started, so let your admin know.
            </Alert>
          )}
          {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        </div>
      )}

      <dl className="grid grid-cols-3 divide-x border-t bg-muted/30 text-sm">
        <div className="min-w-0 px-4 py-3 sm:px-6">
          <dt className="text-xs text-muted-foreground">Today</dt>
          <dd className="mt-0.5 font-medium text-foreground">{formatWorkDate(summary.workDate)}</dd>
        </div>
        <div className="min-w-0 px-4 py-3 sm:px-6">
          <dt className="text-xs text-muted-foreground">Worked today</dt>
          <dd className="mt-0.5 font-medium text-foreground tabular-nums">
            {formatDuration(summary.workedSeconds)}
          </dd>
        </div>
        <div className="min-w-0 px-4 py-3 sm:px-6">
          <dt className="text-xs text-muted-foreground">Sessions today</dt>
          <dd className="mt-0.5 font-medium text-foreground tabular-nums">{summary.sessions}</dd>
        </div>
      </dl>
    </Card>
  );
}
