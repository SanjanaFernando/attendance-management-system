'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageMessage } from '@/components/FullPageMessage';
import { useAuth } from '@/features/auth/auth-context';
import { homeFor } from '@/lib/navigation';

/** `/` sends signed-in users to their home page and everyone else to the login page. */
export default function HomePage() {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated' && user) router.replace(homeFor(user.role));
    else if (status === 'anonymous' || status === 'unreachable') router.replace('/login');
  }, [status, user, router]);

  return <FullPageMessage title="Loading…" />;
}
