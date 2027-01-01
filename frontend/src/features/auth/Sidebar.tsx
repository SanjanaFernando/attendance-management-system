'use client';

import { CarTaxiFront, KeyRound, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { homeFor } from '@/lib/navigation';
import type { UserDTO } from '@/lib/types';
import { cn } from '@/lib/utils';
import { isActivePath, type NavItem, navFor } from './nav-items';

export function BrandMark({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href={homeFor()}
      onClick={onNavigate}
      className="flex items-center gap-2.5 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground">
        <CarTaxiFront aria-hidden="true" className="size-4" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-brand">LessTaxi</span>
        <span className="block text-xs text-muted-foreground">HR &amp; Attendance</span>
      </span>
    </Link>
  );
}

function NavLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        active
          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
          : 'text-sidebar-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary transition-opacity duration-200',
          active ? 'opacity-100' : 'opacity-0',
        )}
      />
      <Icon
        aria-hidden="true"
        className={cn(
          'size-4 transition-colors duration-150',
          active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
        )}
      />
      {item.label}
    </Link>
  );
}

/**
 * Reads the pathname for the active highlight. Under Cache Components `usePathname` can suspend on
 * routes with request-time params (e.g. /admin/employees/[id]), so it sits behind Suspense and the
 * fallback renders the same links without a highlight.
 */
function ActiveNavLinks({
  items,
  onNavigate,
}: {
  items: readonly NavItem[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return items.map((item) => (
    <li key={item.href}>
      <NavLink item={item} active={isActivePath(item.href, pathname)} onNavigate={onNavigate} />
    </li>
  ));
}

/**
 * Who is signed in, plus Change password and Sign out. Plain links rather than a dropdown menu: a menu
 * would add its positioning engine (~24 KB gzipped) to every page for two actions (ADR-009).
 */
function AccountSection({
  user,
  onNavigate,
  onSignOut,
}: {
  user: UserDTO;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const itemClass =
    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium text-sidebar-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2.5 px-2 pb-2">
        <InitialsAvatar name={user.fullName} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{user.fullName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {user.role === 'ADMIN' ? 'Admin' : 'Employee'} · {user.employeeCode}
          </p>
        </div>
      </div>
      <Link href="/account/password" onClick={onNavigate} className={itemClass}>
        <KeyRound aria-hidden="true" className="size-4 text-muted-foreground" />
        Change password
      </Link>
      <button type="button" onClick={onSignOut} className={itemClass}>
        <LogOut aria-hidden="true" className="size-4 text-muted-foreground" />
        Sign out
      </button>
    </div>
  );
}

/** Brand, role-based navigation and the account menu. Used by the desktop sidebar and the mobile sheet. */
export function SidebarContent({
  user,
  onNavigate,
  onSignOut,
}: {
  user: UserDTO;
  /** Called after a link is chosen, e.g. to close the mobile sheet. */
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-4">
        <BrandMark onNavigate={onNavigate} />
      </div>
      <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-3 py-3">
        {navFor(user.role).map((section) => (
          <div key={section.label}>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {section.label}
            </p>
            <ul className="space-y-0.5">
              <Suspense
                fallback={section.items.map((item) => (
                  <li key={item.href}>
                    <NavLink item={item} active={false} onNavigate={onNavigate} />
                  </li>
                ))}
              >
                <ActiveNavLinks items={section.items} onNavigate={onNavigate} />
              </Suspense>
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <AccountSection user={user} onNavigate={onNavigate} onSignOut={onSignOut} />
      </div>
    </div>
  );
}
