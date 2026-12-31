import type { Role } from './types';

/** Where each role lands after logging in (architecture §5.2). */
export function homeFor(role: Role): string {
  return role === 'ADMIN' ? '/admin' : '/dashboard';
}

/**
 * Validates a `?next=` redirect target. Only same-site absolute paths are allowed, so a crafted link
 * like `/login?next=https://evil.example` or `?next=//evil.example` cannot send users elsewhere
 * (open redirect).
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next === '/login' || next.startsWith('/login?') || next.startsWith('/login/')) return null;
  return next;
}
