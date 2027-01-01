'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageMessage } from '@/components/FullPageMessage';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from './auth-context';
import { MobileNav } from './MobileNav';
import { PasswordChangeRequired } from './PasswordChangeRequired';
import { BrandMark, SidebarContent } from './Sidebar';

/**
 * Shell for every signed-in page: requires a session (redirects to /login otherwise) and renders the
 * sticky sidebar on desktop, or a top bar with a navigation sheet below the `lg` breakpoint.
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
        <Button onClick={retry} className="mt-4">
          Retry
        </Button>
      </FullPageMessage>
    );
  }

  if (status !== 'authenticated' || !user) {
    return (
      <FullPageMessage title={status === 'anonymous' ? 'Redirecting to sign in…' : 'Loading…'} />
    );
  }

  const signOut = () => {
    logout();
    router.replace('/login');
  };

  // An admin-set temporary password must be replaced before anything else (FR-AUTH-07). The Toaster
  // stays at the same place in the tree in both branches, so the success toast survives the switch.
  if (user.mustChangePassword) {
    return (
      <>
        <PasswordChangeRequired user={user} onSignOut={signOut} />
        <Toaster />
      </>
    );
  }

  return (
    <>
      <div className="flex flex-1">
        <a
          href="#main-content"
          className="sr-only rounded-md bg-card px-3 py-2 text-sm font-medium shadow-md ring-2 ring-ring focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>

        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
          <SidebarContent user={user} onSignOut={signOut} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card px-4 lg:hidden">
            <MobileNav user={user} onSignOut={signOut} />
            <BrandMark />
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8"
          >
            {children}
          </main>
        </div>
      </div>
      <Toaster />
    </>
  );
}
