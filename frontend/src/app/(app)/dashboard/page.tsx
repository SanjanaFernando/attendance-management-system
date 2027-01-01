'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { lazy, Suspense } from 'react';
import { LoadingState, TableSkeleton } from '@/components/app/LoadingState';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { getCurrentAttendance, getMySessions } from '@/features/attendance/attendance-api';
import { CheckInOutCard } from '@/features/attendance/CheckInOutCard';
import { SessionsTable } from '@/features/attendance/SessionsTable';
import { errorMessage } from '@/lib/error-message';
import { useApiResource } from '@/lib/use-api-resource';
import { useAutoRefresh } from '@/lib/use-auto-refresh';

// Admin-only code and its requests; employees never download it.
const AdminPanel = lazy(() =>
  import('@/features/admin/AdminPanel').then((m) => ({ default: m.AdminPanel })),
);

/**
 * Home page for every role (FR-UI-02): check in/out, today's totals and today's sessions. Admins
 * also get the team's Today overview, recent activity and shortcuts to the admin pages.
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
    <div className="space-y-8">
      <PageHeader
        title={`Hello, ${user?.fullName ?? ''}`}
        description={
          <>
            Employee code <span className="font-mono">{user?.employeeCode}</span>
          </>
        }
      />

      <section aria-labelledby="my-day-heading" className="space-y-4">
        <h2 id="my-day-heading" className="sr-only">
          My attendance today
        </h2>

        {current.error !== undefined && (
          <Alert
            tone="error"
            action={
              <Button variant="outline" size="sm" onClick={current.reload}>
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
            <LoadingState>
              <Skeleton className="h-[188px] rounded-xl" />
            </LoadingState>
          )
        )}

        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
            <h3 className="text-sm font-semibold text-foreground">Today&apos;s sessions</h3>
            <Link
              href="/attendance"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View history
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
          {sessions.error !== undefined ? (
            <div className="p-5">
              <Alert tone="error">{errorMessage(sessions.error)}</Alert>
            </div>
          ) : sessions.data ? (
            <SessionsTable
              sessions={sessions.data.data}
              showDate={false}
              emptyText="No sessions yet today."
            />
          ) : (
            <LoadingState>
              <TableSkeleton rows={2} columns={4} />
            </LoadingState>
          )}
        </Card>
      </section>

      {user?.role === 'ADMIN' && (
        <Suspense
          fallback={
            <LoadingState>
              <Skeleton className="h-72 rounded-xl" />
            </LoadingState>
          }
        >
          <AdminPanel />
        </Suspense>
      )}
    </div>
  );
}
