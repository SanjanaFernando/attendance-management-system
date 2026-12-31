import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from '@/lib/security-headers';

const directives = (csp: string) =>
  new Map(
    csp.split(';').map((d) => {
      const [name, ...values] = d.trim().split(/\s+/);
      return [name!, values] as const;
    }),
  );

describe('contentSecurityPolicy', () => {
  const prod = directives(
    contentSecurityPolicy({ apiUrl: 'http://localhost:4000/api/v1', isDev: false }),
  );

  it('only allows the app itself and the API origin for network calls', () => {
    expect(prod.get('connect-src')).toEqual(["'self'", 'http://localhost:4000']);
  });

  it('blocks scripts from other origins and eval in production', () => {
    expect(prod.get('script-src')).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it('allows eval only in development', () => {
    const dev = directives(
      contentSecurityPolicy({ apiUrl: 'http://localhost:4000/api/v1', isDev: true }),
    );
    expect(dev.get('script-src')).toContain("'unsafe-eval'");
  });

  it('forbids framing, plugins and base/form hijacking', () => {
    expect(prod.get('frame-ancestors')).toEqual(["'none'"]);
    expect(prod.get('object-src')).toEqual(["'none'"]);
    expect(prod.get('base-uri')).toEqual(["'self'"]);
    expect(prod.get('form-action')).toEqual(["'self'"]);
    expect(prod.get('default-src')).toEqual(["'self'"]);
  });

  it('upgrades insecure requests only for an HTTPS API (it would break a local http:// API)', () => {
    expect(prod.has('upgrade-insecure-requests')).toBe(false);
    const https = directives(
      contentSecurityPolicy({ apiUrl: 'https://api.lesstaxi.example/api/v1', isDev: false }),
    );
    expect(https.has('upgrade-insecure-requests')).toBe(true);
    expect(https.get('connect-src')).toEqual(["'self'", 'https://api.lesstaxi.example']);
  });
});

describe('securityHeaders', () => {
  it('includes the hardening headers', () => {
    const headers = Object.fromEntries(
      securityHeaders({ apiUrl: 'http://localhost:4000/api/v1', isDev: false }).map((h) => [
        h.key,
        h.value,
      ]),
    );
    expect(Object.keys(headers).sort()).toEqual([
      'Content-Security-Policy',
      'Permissions-Policy',
      'Referrer-Policy',
      'X-Content-Type-Options',
      'X-Frame-Options',
    ]);
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });
});
