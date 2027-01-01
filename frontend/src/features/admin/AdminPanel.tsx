'use client';

import {
  ArrowRight,
  CalendarClock,
  ChartColumn,
  ChevronRight,
  History,
  type LucideIcon,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/EmptyState';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { LoadingState } from '@/components/app/LoadingState';
import { StatCard } from '@/components/app/StatCard';
import { Alert } from '@/components/Alert';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { SessionStatusBadge } from '@/features/attendance/SessionStatusBadge';
import { listEmployees } from '@/features/employees/employees-api';
import { APP_TIMEZONE } from '@/lib/config';
import { errorMessage } from '@/lib/error-message';
import { formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { useApiResource } from '@/lib/use-api-resource';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import { listAllSessions } from './admin-api';
import { TodayOverview } from './TodayOverview';

const RECENT = 8;

const QUICK_ACTIONS: readonly { href: string; title: string; text: string; icon: LucideIcon }[] = [
  {
    href: '/admin/employees/new',
    title: 'Add employee',
    text: 'Create an account and set a temporary password.',
    icon: UserPlus,
  },
  {
    href: '/admin/employees',
    title: 'Employee directory',
    text: 'Edit details, deactivate leavers, reset passwords.',
    icon: Users,
  },
  {
    href: '/admin/attendance',
    title: 'Team attendance',
    text: 'Every check-in and check-out, by employee and date.',
    icon: CalendarClock,
  },
  {
    href: '/admin/reports',
    title: 'Monthly report',
    text: 'Worked time per employee per day, with CSV export.',
    icon: ChartColumn,
  },
];

/**
 * The admin part of the dashboard: the team's Today overview (with force-close), the latest sessions
 * and shortcuts. Shown only to admins; the API enforces access either way.
 */
export function AdminPanel() {
  const { api } = useAuth();
  // `limit: 1`: only the total is needed (meta.total counts every employee record, inactive included).
  const employees = useApiResource('employees:total', (signal) =>
    listEmployees(api, { limit: 1 }, signal),
  );
  // Sorted newest first by the API (work date, then check-in time), default range the last 30 days.
  const recent = useApiResource('attendance:recent', (signal) =>
    listAllSessions(api, { limit: RECENT }, signal),
  );
  useAutoRefresh(recent.reload);

  return (
    <div className="space-y-8">
      <TodayOverview
        extraStat={
          <StatCard
            label="Total employees"
            value={employees.data?.meta.total ?? '—'}
            hint="Including inactive"
            icon={Users}
            tone="navy"
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="recent-heading" className="min-w-0 lg:col-span-2">
          <Card className="h-full gap-0 py-0">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
              <h2 id="recent-heading" className="text-sm font-semibold text-foreground">
                Recent activity
              </h2>
              <Link
                href="/admin/attendance"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                View all
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </div>
            {recent.error !== undefined ? (
              <div className="p-5">
                <Alert tone="error">{errorMessage(recent.error)}</Alert>
              </div>
            ) : !recent.data ? (
              <LoadingState className="space-y-4 p-5">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="size-9 rounded-full" />
                    <Skeleton className="h-4 flex-1" />
                  </div>
                ))}
              </LoadingState>
            ) : recent.data.data.length === 0 ? (
              <EmptyState
                icon={History}
                title="No attendance in the last 30 days."
                className="py-8"
              />
            ) : (
              <ul className="divide-y" aria-label="Latest sessions">
                {recent.data.data.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <InitialsAvatar name={s.employee.fullName} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/employees/${s.employee.id}`}
                        className="block truncate text-sm font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {s.employee.fullName}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground tabular-nums">
                        {formatWorkDate(s.workDate)} · {formatTime(s.checkInAt, APP_TIMEZONE)}
                        {s.checkOutAt && ` – ${formatTime(s.checkOutAt, APP_TIMEZONE)}`}
                        {s.durationSeconds !== null && ` · ${formatDuration(s.durationSeconds)}`}
                      </p>
                    </div>
                    <SessionStatusBadge session={s} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section aria-labelledby="shortcuts-heading" className="min-w-0">
          <Card className="h-full gap-0 py-0">
            <h2
              id="shortcuts-heading"
              className="border-b px-5 py-3.5 text-sm font-semibold text-foreground"
            >
              Shortcuts
            </h2>
            <ul className="p-2">
              {QUICK_ACTIONS.map(({ href, title, text, icon: Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group flex items-center gap-3 rounded-lg p-3 transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-info-soft text-primary"
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{title}</span>
                      <span className="block text-xs text-muted-foreground">{text}</span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </div>
  );
}
