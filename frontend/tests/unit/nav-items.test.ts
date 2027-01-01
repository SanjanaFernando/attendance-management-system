import { describe, expect, it } from 'vitest';
import { isActivePath, navFor } from '@/features/auth/nav-items';

const hrefs = (role: 'ADMIN' | 'EMPLOYEE') =>
  navFor(role).flatMap((section) => section.items.map((item) => item.href));

describe('navFor', () => {
  it('shows employees only their own pages, with no empty Admin section', () => {
    expect(hrefs('EMPLOYEE')).toEqual(['/dashboard', '/attendance']);
    expect(navFor('EMPLOYEE').map((s) => s.label)).toEqual(['Workspace']);
  });

  it('adds the admin pages for admins', () => {
    expect(hrefs('ADMIN')).toEqual([
      '/dashboard',
      '/attendance',
      '/admin/employees',
      '/admin/attendance',
      '/admin/reports',
    ]);
  });
});

describe('isActivePath', () => {
  it.each([
    ['/admin/employees', '/admin/employees', true],
    ['/admin/employees', '/admin/employees/new', true],
    ['/admin/employees', '/admin/employees/665f1c2ab3c4d5e6f7a8b9c0', true],
    ['/attendance', '/admin/attendance', false],
    ['/admin/attendance', '/admin/attendance-export', false],
    ['/dashboard', '/', false],
  ])('%s on %s -> %s', (href, pathname, expected) => {
    expect(isActivePath(href, pathname)).toBe(expected);
  });
});
