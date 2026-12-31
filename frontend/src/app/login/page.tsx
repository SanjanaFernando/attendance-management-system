'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { LoginForm } from '@/features/auth/LoginForm';
import { homeFor } from '@/lib/navigation';

export default function LoginPage() {
  const { status, user } = useAuth();
  const router = useRouter();

  // Already signed in (e.g. opened /login in a tab with a live session): go home instead.
  useEffect(() => {
    if (status === 'authenticated' && user) router.replace(homeFor(user.role));
  }, [status, user, router]);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-amber-600">LessTaxi</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">HR &amp; Attendance</h1>
          <p className="mt-2 text-sm text-slate-500">Sign in with your work email</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">
          Forgot your password? Ask an administrator to reset it.
        </p>
      </div>
    </main>
  );
}
