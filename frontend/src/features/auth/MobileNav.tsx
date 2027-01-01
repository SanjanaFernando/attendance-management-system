'use client';

import { Menu } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { UserDTO } from '@/lib/types';

const loadSheet = () => import('./NavSheet');
const NavSheet = lazy(loadSheet);

/**
 * Menu button for screens below `lg`. The sheet's code loads on first use and is preloaded as soon as
 * the pointer or focus reaches the button, so opening it doesn't wait on the network in practice.
 */
export function MobileNav({ user, onSignOut }: { user: UserDTO; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const preload = () => void loadSheet();

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={preload}
        onPointerDown={preload}
        onFocus={preload}
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <Menu aria-hidden="true" className="size-5" />
      </Button>
      {used && (
        <Suspense fallback={null}>
          <NavSheet
            open={open}
            onOpenChange={setOpen}
            user={user}
            onSignOut={() => {
              setOpen(false);
              onSignOut();
            }}
          />
        </Suspense>
      )}
    </>
  );
}
