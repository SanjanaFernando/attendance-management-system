'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { useAuth } from '@/features/auth/auth-context';
import { isApiError } from '@/lib/api-client';
import { useNow } from '@/lib/clock';
import { APP_TIMEZONE } from '@/lib/config';
import { todayIn } from '@/lib/dates';
import { errorMessage } from '@/lib/error-message';
import { elapsedSeconds, formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { useApiResource } from '@/lib/use-api-resource';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import { forceCloseSession, getTodayOverview, type TodayOverview as Overview } from './admin-api';

type Row = Overview['currentlyCheckedIn'][number];

/**
 * Live overview for admins (FR-REP-02): who is checked in right now, how many attended today, and a
 * force-close action for forgotten check-outs (FR-ATT-07). The close time is always the server's.
 */
export function TodayOverview() {
  const { api } = useAuth();
  const overview = useApiResource('reports:today', (signal) => getTodayOverview(api, signal));
  // Employees check in and out from their own devices; keep the list current.
  useAutoRefresh(overview.reload);
  const [closing, setClosing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );

  async function forceClose(row: Row) {
    if (closing) return;
    const ok = window.confirm(
      `Close ${row.employee.fullName}'s session now? It will end at the current time and be marked ` +
        'as closed by an admin.',
    );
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
    <section
      aria-labelledby="today-heading"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="today-heading" className="text-base font-semibold text-slate-900">
            Today
          </h2>
          {data && <p className="text-sm text-slate-500">{formatWorkDate(data.workDate)}</p>}
        </div>
        <Button variant="secondary" size="sm" onClick={overview.reload} disabled={overview.loading}>
          {overview.loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>

      {overview.error !== undefined && <Alert tone="error">{errorMessage(overview.error)}</Alert>}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {!data ? (
        overview.loading && <p className="py-4 text-center text-sm text-slate-400">Loading…</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <Stat label="Checked in now" value={data.currentlyCheckedIn.length} />
            <Stat label="Attended today" value={data.attendedToday} />
            <Stat label="Active employees" value={data.activeEmployees} />
          </dl>

          {data.currentlyCheckedIn.length === 0 ? (
            <p className="py-2 text-sm text-slate-500">Nobody is checked in right now.</p>
          ) : (
            <ul className="divide-y divide-slate-100" aria-label="Currently checked in">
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
        </>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums text-slate-900">{value}</dd>
    </div>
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
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link
          href={`/admin/employees/${row.employee.id}`}
          className="font-medium text-slate-900 hover:text-amber-700"
        >
          {row.employee.fullName}
        </Link>
        <span className="ml-2 font-mono text-xs text-slate-500">{row.employee.employeeCode}</span>
        <p className="text-sm text-slate-500">
          since {formatTime(row.checkInAt, APP_TIMEZONE)}
          {startedOn !== today && ` on ${formatWorkDate(startedOn)}`}
          {now > 0 && ` · ${formatDuration(elapsedSeconds(row.checkInAt, now))}`}
          {row.exceedsMaxDuration && (
            <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200">
              Open too long
            </span>
          )}
        </p>
      </div>
      <Button variant="danger" size="sm" onClick={onForceClose} disabled={disabled}>
        {busy ? 'Closing…' : 'Force close'}
      </Button>
    </li>
  );
}
