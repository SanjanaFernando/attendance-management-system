import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../src/lib/errors.js';
import { authorize } from '../../../src/middleware/authorize.js';
import type { Role } from '../../../src/modules/users/user.model.js';

function run(auth: Request['auth'], ...roles: Role[]): unknown {
  const next = vi.fn();
  authorize(...roles)({ auth } as Request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return next.mock.calls[0]?.[0];
}

describe('authorize', () => {
  const userId = '665f1c2ab3c4d5e6f7a8b9c0';

  it('calls next() with no error for an allowed role', () => {
    expect(run({ userId, role: 'ADMIN' }, 'ADMIN')).toBeUndefined();
    expect(run({ userId, role: 'EMPLOYEE' }, 'ADMIN', 'EMPLOYEE')).toBeUndefined();
  });

  it('passes FORBIDDEN for a role that is not allowed', () => {
    const err = run({ userId, role: 'EMPLOYEE' }, 'ADMIN');
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('FORBIDDEN');
  });

  it('passes UNAUTHENTICATED when authenticate() did not run', () => {
    const err = run(undefined, 'ADMIN');
    expect((err as AppError).code).toBe('UNAUTHENTICATED');
  });
});
