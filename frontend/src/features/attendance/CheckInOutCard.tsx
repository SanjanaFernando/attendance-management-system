'use client';

import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { useAuth } from '@/features/auth/auth-context';
import { isApiError } from '@/lib/api-client';
import { useNow } from '@/lib/clock';
import { APP_TIMEZONE } from '@/lib/config';
import { errorMessage } from '@/lib/error-message';
import { formatClock, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { checkIn, checkOut, type CurrentAttendance } from './attendance-api';
import { summariseToday } from './today-summary';

type Notice = { tone: 'error' | 'info'; text: string } | null;

/**
 * Check-in / check-out (FR-ATT-01/02). The button is disabled while a request is in flight, so a
 * double click cannot send two requests. The server is the source of truth: after any action, and after
 * a 409 (e.g. another tab already acted), the parent reloads the current state.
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
      if (open) await checkOut(api);
      else await checkIn(api);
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
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {open ? 'Checked in' : 'Not checked in'}
          </p>
          {open ? (
            <>
              <p className="mt-1 text-4xl font-semibold tabular-nums text-slate-900">
                {formatClock(summary.openElapsedSeconds ?? 0)}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                since {formatTime(open.checkInAt, APP_TIMEZONE)}
                {summary.openFromEarlierDay && ` on ${formatWorkDate(open.workDate)}`}
              </p>
            </>
          ) : (
            <p className="mt-1 text-lg text-slate-700">Ready when you are.</p>
          )}
        </div>
        <Button
          size="lg"
          variant={open ? 'danger' : 'success'}
          onClick={act}
          disabled={busy}
          aria-busy={busy}
          className="w-full min-w-40 sm:w-auto"
        >
          {busy ? (open ? 'Checking out…' : 'Checking in…') : open ? 'Check out' : 'Check in'}
        </Button>
      </div>

      {summary.openFromEarlierDay && (
        <div className="mt-4">
          <Alert tone="warning">
            This session started on {formatWorkDate(open!.workDate)} and is still open. If you
            forgot to check out, check out now. The session will count all the time since it
            started, so let your admin know.
          </Alert>
        </div>
      )}

      {notice && (
        <div className="mt-4">
          <Alert tone={notice.tone}>{notice.text}</Alert>
        </div>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-slate-500">Today</dt>
          <dd className="font-medium text-slate-900">{formatWorkDate(summary.workDate)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Worked today</dt>
          <dd className="font-medium tabular-nums text-slate-900">
            {formatDuration(summary.workedSeconds)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Sessions today</dt>
          <dd className="font-medium tabular-nums text-slate-900">{summary.sessions}</dd>
        </div>
      </dl>
    </section>
  );
}
