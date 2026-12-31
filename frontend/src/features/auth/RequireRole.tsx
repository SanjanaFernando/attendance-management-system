'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageMessage } from '@/components/FullPageMessage';
import { homeFor } from '@/lib/navigation';
import type { Role } from '@/lib/types';
import { useAuth } from './auth-context';

/**
 * Shows children only to users with the given role, and sends everyone else to their own home page.
 * UX only: the API refuses every admin call from non-admins with 403 regardless (security design §1).
 * Must render inside <AppShell>, which guarantees a signed-in user.
 */
export function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const allowed = user?.role === role;

  useEffect(() => {
    if (user && !allowed) router.replace(homeFor(user.role));
  }, [user, allowed, router]);

  if (!allowed) {
    return (
      <FullPageMessage title="This page is for administrators. Taking you to your dashboard…" />
    );
  }
  return <>{children}</>;
}
