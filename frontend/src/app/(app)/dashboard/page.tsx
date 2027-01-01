'use client';

import Link from 'next/link';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { AdminPanel } from '@/features/admin/AdminPanel';
import { useAuth } from '@/features/auth/auth-context';
import { getCurrentAttendance, getMySessions } from '@/features/attendance/attendance-api';
import { CheckInOutCard } from '@/features/attendance/CheckInOutCard';
import { SessionsTable } from '@/features/attendance/SessionsTable';
import { errorMessage } from '@/lib/error-message';
import { useApiResource } from '@/lib/use-api-resource';
import { useAutoRefresh } from '@/lib/use-auto-refresh';

/**
 * Home page for every role (FR-UI-02): check in/out, today's totals and today's sessions. Admins
 * also get the team's Today overview and links to the admin pages.
 */
export default function DashboardPage() {
  const { api, user } = useAuth();

  const current = useApiResource('current', (signal) => getCurrentAttendance(api, signal));
  const today = current.data?.today.workDate ?? null;

  // Today's sessions; waits for the server's work date so the browser's own date never decides "today".
  const sessions = useApiResource(today && `today:${today}`, (signal) =>
    getMySessions(api, { from: today!, to: today!, limit: 100 }, signal),
  );

  const refresh = () => {
    current.reload();
    sessions.reload();
  };
  // The session can be closed elsewhere (another tab, or an admin force-close), so re-check the server.
  useAutoRefresh(refresh);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Hello, {user?.fullName}</h1>
        <p className="mt-1 text-sm text-slate-500">Employee code {user?.employeeCode}</p>
      </header>

      {current.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={current.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(current.error)}
        </Alert>
      )}

      {current.data ? (
        <CheckInOutCard current={current.data} onChanged={refresh} />
      ) : (
        current.loading && (
          <div className="h-48 animate-pulse rounded-xl bg-slate-200/60" aria-label="Loading" />
        )
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Today&apos;s sessions</h2>
          <Link
            href="/attendance"
            className="text-sm font-medium text-amber-700 hover:text-amber-800"
          >
            View history →
          </Link>
        </div>
        {sessions.error !== undefined ? (
          <Alert tone="error">{errorMessage(sessions.error)}</Alert>
        ) : sessions.data ? (
          <SessionsTable
            sessions={sessions.data.data}
            showDate={false}
            emptyText="No sessions yet today."
          />
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
        )}
      </section>

      {user?.role === 'ADMIN' && <AdminPanel />}
    </div>
  );
}
