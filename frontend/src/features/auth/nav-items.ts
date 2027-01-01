import {
  CalendarClock,
  ChartColumn,
  History,
  LayoutDashboard,
  type LucideIcon,
  Users,
} from 'lucide-react';
import type { Role } from '@/lib/types';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: readonly Role[];
}

export interface NavSection {
  label: string;
  items: readonly NavItem[];
}

/**
 * Navigation only: hiding a link is UX, not access control. `/admin/*` is guarded by RequireRole and,
 * above all, by the API's 403s. Change password lives in the account menu.
 */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    label: 'Workspace',
    items: [
      {
        href: '/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        roles: ['EMPLOYEE', 'ADMIN'],
      },
      { href: '/attendance', label: 'My attendance', icon: History, roles: ['EMPLOYEE', 'ADMIN'] },
    ],
  },
  {
    label: 'Admin',
    items: [
      { href: '/admin/employees', label: 'Employees', icon: Users, roles: ['ADMIN'] },
      {
        href: '/admin/attendance',
        label: 'Team attendance',
        icon: CalendarClock,
        roles: ['ADMIN'],
      },
      { href: '/admin/reports', label: 'Reports', icon: ChartColumn, roles: ['ADMIN'] },
    ],
  },
];

/** The sections and links a role sees. Sections with no visible links are left out. */
export function navFor(role: Role): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(role)),
  })).filter((section) => section.items.length > 0);
}

/** A link is active on its own page and on pages below it (e.g. /admin/employees/new). */
export function isActivePath(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
