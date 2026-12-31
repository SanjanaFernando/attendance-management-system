import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AppError,
  ERROR_CATALOGUE,
  type ErrorCode,
  zodIssuesToDetails,
} from '../../../src/lib/errors.js';

describe('AppError', () => {
  it('takes its status and default message from the catalogue', () => {
    const err = new AppError('ALREADY_CHECKED_IN');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AppError');
    expect(err.code).toBe('ALREADY_CHECKED_IN');
    expect(err.status).toBe(409);
    expect(err.message).toBe('You already have an open attendance session');
    expect(err.details).toBeUndefined();
  });

  it('accepts a custom message, details and cause', () => {
    const cause = new Error('root');
    const err = new AppError('NOT_FOUND', 'Employee not found', { id: 'x' }, { cause });
    expect(err.message).toBe('Employee not found');
    expect(err.details).toEqual({ id: 'x' });
    expect(err.cause).toBe(cause);
  });

  it.each(Object.entries(ERROR_CATALOGUE))(
    '%s maps to a valid HTTP error status',
    (code, entry) => {
      const err = new AppError(code as ErrorCode);
      expect(err.status).toBe(entry.status);
      expect(err.status).toBeGreaterThanOrEqual(400);
      expect(err.status).toBeLessThan(600);
      expect(entry.message.length).toBeGreaterThan(0);
    },
  );

  it('documents the spec status codes', () => {
    expect(new AppError('VALIDATION_ERROR').status).toBe(400);
    expect(new AppError('UNAUTHENTICATED').status).toBe(401);
    expect(new AppError('INVALID_CREDENTIALS').status).toBe(401);
    expect(new AppError('FORBIDDEN').status).toBe(403);
    expect(new AppError('NOT_FOUND').status).toBe(404);
    expect(new AppError('DUPLICATE_EMAIL').status).toBe(409);
    expect(new AppError('PAYLOAD_TOO_LARGE').status).toBe(413);
    expect(new AppError('RATE_LIMITED').status).toBe(429);
    expect(new AppError('INTERNAL_ERROR').status).toBe(500);
  });
});

describe('zodIssuesToDetails', () => {
  const schema = z
    .object({ email: z.email(), items: z.array(z.object({ n: z.number() })) })
    .strict();

  it('joins nested paths and applies the prefix', () => {
    const result = schema.safeParse({ email: 'nope', items: [{ n: 'x' }], extra: 1 });
    expect(result.success).toBe(false);
    const details = zodIssuesToDetails(result.error!, 'body');
    const paths = details.map((d) => d.path);
    expect(paths).toContain('body.email');
    expect(paths).toContain('body.items.0.n');
    expect(paths).toContain('body'); // unrecognized key issue sits at the root of the part
    expect(details.every((d) => typeof d.message === 'string' && d.message.length > 0)).toBe(true);
  });

  it('works without a prefix', () => {
    const result = z.object({ a: z.string() }).safeParse({});
    expect(zodIssuesToDetails(result.error!)).toEqual([
      { path: 'a', message: expect.any(String) as string },
    ]);
  });
});
