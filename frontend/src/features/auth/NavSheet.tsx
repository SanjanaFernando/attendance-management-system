'use client';

import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import type { UserDTO } from '@/lib/types';
import { SidebarContent } from './Sidebar';

/**
 * The mobile navigation sheet. Loaded on demand by MobileNav (default export for React.lazy), so the
 * dialog primitives are not part of every page's initial JavaScript.
 */
export default function NavSheet({
  open,
  onOpenChange,
  user,
  onSignOut,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserDTO;
  onSignOut: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-72 gap-0 bg-sidebar p-0">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <SheetDescription className="sr-only">Pages and account actions</SheetDescription>
        <SidebarContent user={user} onNavigate={() => onOpenChange(false)} onSignOut={onSignOut} />
      </SheetContent>
    </Sheet>
  );
}
