/**
 * Where users land after logging in (architecture §5.2). Both roles share /dashboard; admins
 * see the extra admin panel there.
 */
export function homeFor(): string {
  return '/dashboard';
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
