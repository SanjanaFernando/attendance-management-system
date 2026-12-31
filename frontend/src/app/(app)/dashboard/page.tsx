'use client';

import { useAuth } from '@/features/auth/auth-context';

/** Placeholder until T16 adds check-in / check-out and today's sessions. */
export default function DashboardPage() {
  const { user } = useAuth();
  return (
    <section>
      <h1 className="text-xl font-semibold text-slate-900">Welcome, {user?.fullName}</h1>
      <p className="mt-2 text-sm text-slate-500">
        Employee code {user?.employeeCode}. Check-in and your attendance arrive here next.
      </p>
    </section>
  );
}
