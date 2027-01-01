'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageMessage } from '@/components/FullPageMessage';
import type { Role } from '@/lib/types';
import { useAuth } from './auth-context';

interface NavItem {
  href: string;
  label: string;
  roles: readonly Role[];
}

/** Navigation only; the API enforces access. */
const NAV: readonly NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', roles: ['EMPLOYEE', 'ADMIN'] },
  { href: '/attendance', label: 'My history', roles: ['EMPLOYEE', 'ADMIN'] },
  { href: '/admin/employees', label: 'Employees', roles: ['ADMIN'] },
  { href: '/admin/attendance', label: 'Attendance', roles: ['ADMIN'] },
  { href: '/admin/reports', label: 'Reports', roles: ['ADMIN'] },
  { href: '/account/password', label: 'Password', roles: ['EMPLOYEE', 'ADMIN'] },
];

/**
 * Shell for every signed-in page: requires a session (redirects to /login otherwise) and renders the
 * header with role-based navigation and sign-out.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { status, user, logout, retry } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'anonymous') {
      // window.location instead of usePathname(): no Suspense boundary needed on prerendered routes.
      const next = `${window.location.pathname}${window.location.search}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
    }
  }, [status, router]);

  if (status === 'unreachable') {
    return (
      <FullPageMessage title="Cannot reach the server">
        <p>Your session is saved. Check that the API is running, then try again.</p>
        <button
          type="button"
          onClick={retry}
          className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Retry
        </button>
      </FullPageMessage>
    );
  }

  if (status !== 'authenticated' || !user) {
    return (
      <FullPageMessage title={status === 'anonymous' ? 'Redirecting to sign in…' : 'Loading…'} />
    );
  }

  const items = NAV.filter((item) => item.roles.includes(user.role));

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="text-sm font-bold text-slate-900">
            <span className="text-amber-600">LessTaxi</span> HR
          </Link>
          {/* On phones the nav takes its own row (order-last) and scrolls sideways instead of wrapping. */}
          <nav
            aria-label="Main"
            className="order-last -mx-4 flex w-full items-center gap-4 overflow-x-auto px-4 pb-1 text-sm whitespace-nowrap sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-slate-600 hover:text-slate-900"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="max-w-40 truncate text-slate-700 sm:max-w-none">
              {user.fullName}
              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                {user.role === 'ADMIN' ? 'Admin' : 'Employee'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                logout();
                router.replace('/login');
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
