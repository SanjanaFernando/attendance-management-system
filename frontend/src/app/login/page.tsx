'use client';

import { CarTaxiFront } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';
import { LoginForm } from '@/features/auth/LoginForm';
import { homeFor } from '@/lib/navigation';

export default function LoginPage() {
  const { status, user } = useAuth();
  const router = useRouter();

  // Already signed in (e.g. opened /login in a tab with a live session): go home instead.
  useEffect(() => {
    if (status === 'authenticated' && user) router.replace(homeFor());
  }, [status, user, router]);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm duration-300 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand text-brand-foreground">
            <CarTaxiFront aria-hidden="true" className="size-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-brand">LessTaxi</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            HR &amp; Attendance
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Sign in with your work email</p>
        </div>
        <Card className="gap-0 p-6">
          <LoginForm />
        </Card>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Forgot your password? Ask an administrator to reset it.
        </p>
      </div>
    </main>
  );
}
