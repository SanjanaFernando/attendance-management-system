export interface SecurityHeaderOptions {
  /** API base URL; only its origin is allowed for fetch/XHR (connect-src). */
  apiUrl: string;
  /** `next dev` needs 'unsafe-eval' for React's development tooling. */
  isDev: boolean;
}

/**
 * Content-Security-Policy for this app (security design T13/T19, Next.js "CSP without nonces").
 *
 * Every page is prerendered as static HTML (Cache Components), and Next.js inlines small hydration
 * scripts into it. Nonces would require rendering every page per request, so inline scripts and styles
 * are allowed instead. The remaining directives still block what XSS usually relies on: loading scripts
 * from other origins, sending data to other origins (connect-src), plugins, framing, and <base> tricks.
 */
export function contentSecurityPolicy({ apiUrl, isDev }: SecurityHeaderOptions): string {
  const api = new URL(apiUrl);
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${api.origin}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  // Only safe when the API itself is HTTPS; otherwise it would break calls to a local http:// API.
  if (api.protocol === 'https:') directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

/** Headers sent with every page (next.config.ts `headers()`). */
export function securityHeaders(options: SecurityHeaderOptions): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(options) },
    // Legacy equivalent of frame-ancestors 'none' (clickjacking, security design T19).
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ];
}
