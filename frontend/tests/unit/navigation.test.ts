import { describe, expect, it } from 'vitest';
import { loginErrorMessage } from '@/features/auth/login-error-message';
import { ApiError } from '@/lib/api-client';
import { homeFor, safeNextPath } from '@/lib/navigation';

describe('homeFor', () => {
  it('sends admins to /admin and employees to /dashboard', () => {
    expect(homeFor('ADMIN')).toBe('/admin');
    expect(homeFor('EMPLOYEE')).toBe('/dashboard');
  });
});

describe('safeNextPath (open redirect protection)', () => {
  it.each(['/dashboard', '/admin/employees?page=2', '/attendance#today'])('allows %s', (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    null,
    undefined,
    '',
    'dashboard',
    'https://evil.example',
    '//evil.example/path',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/login?next=/admin',
  ])('rejects %j', (path) => {
    expect(safeNextPath(path)).toBeNull();
  });
});

describe('loginErrorMessage', () => {
  const apiError = (code: ConstructorParameters<typeof ApiError>[0]['code'], extra = {}) =>
    new ApiError({ status: 400, code, message: 'server text', ...extra });

  it('uses one message for wrong email or password (no account enumeration)', () => {
    expect(loginErrorMessage(apiError('INVALID_CREDENTIALS'))).toBe('Incorrect email or password.');
  });

  it('tells the user how long to wait when rate limited', () => {
    expect(loginErrorMessage(apiError('RATE_LIMITED', { retryAfterSeconds: 840 }))).toBe(
      'Too many attempts. Please try again in 14 minutes.',
    );
    expect(loginErrorMessage(apiError('RATE_LIMITED', { retryAfterSeconds: 30 }))).toBe(
      'Too many attempts. Please try again in 1 minute.',
    );
    expect(loginErrorMessage(apiError('RATE_LIMITED'))).toBe(
      'Too many attempts. Please try again later.',
    );
  });

  it('explains an unreachable server', () => {
    expect(loginErrorMessage(apiError('NETWORK_ERROR'))).toContain('Cannot reach the server');
  });

  it('never shows raw server text or non-API errors', () => {
    expect(loginErrorMessage(apiError('INTERNAL_ERROR'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(loginErrorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});
