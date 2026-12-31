import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/lib/errors.js';
import { durationToSeconds, signAccessToken, verifyAccessToken } from '../../../src/lib/jwt.js';

const SECRET = 'unit-test-secret-that-is-longer-than-32-characters';
const SUB = '665f1c2ab3c4d5e6f7a8b9c0';
const claims = { sub: SUB, role: 'EMPLOYEE' as const, tv: 2 };

function expectUnauthenticated(fn: () => unknown): void {
  try {
    fn();
    expect.unreachable('expected verifyAccessToken to throw');
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('UNAUTHENTICATED');
  }
}

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['8h', 28_800],
    ['1d', 86_400],
  ])('%s -> %d', (value, seconds) => {
    expect(durationToSeconds(value)).toBe(seconds);
  });

  it('throws on an invalid format', () => {
    expect(() => durationToSeconds('8 hours')).toThrow();
  });
});

describe('signAccessToken / verifyAccessToken', () => {
  it('round-trips the claims', () => {
    const token = signAccessToken(claims, { secret: SECRET, expiresInSeconds: 60 });
    expect(verifyAccessToken(token, SECRET)).toEqual(claims);
  });

  it('signs with HS256, sets sub and exp, and carries no PII', () => {
    const token = signAccessToken(claims, { secret: SECRET, expiresInSeconds: 3600 });
    const decoded = jwt.decode(token, { complete: true })!;
    const payload = decoded.payload as Record<string, unknown>;

    expect(decoded.header.alg).toBe('HS256');
    expect(payload.sub).toBe(SUB);
    expect(payload.exp).toBe((payload.iat as number) + 3600);
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'role', 'sub', 'tv']);
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign(
      { role: 'EMPLOYEE', tv: 0, exp: Math.floor(Date.now() / 1000) - 10 },
      SECRET,
      { subject: SUB },
    );
    expectUnauthenticated(() => verifyAccessToken(expired, SECRET));
  });

  it('rejects a token signed with another secret', () => {
    const token = signAccessToken(claims, {
      secret: 'another-secret-that-is-also-longer-than-32-chars',
      expiresInSeconds: 60,
    });
    expectUnauthenticated(() => verifyAccessToken(token, SECRET));
  });

  it('rejects an unsigned (alg: none) token', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: SUB, role: 'ADMIN', tv: 0, exp: 9_999_999_999 }),
    ).toString('base64url');
    expectUnauthenticated(() => verifyAccessToken(`${header}.${payload}.`, SECRET));
  });

  it('rejects other HMAC algorithms even with the right secret', () => {
    const hs512 = jwt.sign({ role: 'ADMIN', tv: 0 }, SECRET, {
      algorithm: 'HS512',
      subject: SUB,
      expiresIn: 60,
    });
    expectUnauthenticated(() => verifyAccessToken(hs512, SECRET));
  });

  it.each([
    ['missing tv', { role: 'EMPLOYEE' }, SUB],
    ['negative tv', { role: 'EMPLOYEE', tv: -1 }, SUB],
    ['unknown role', { role: 'ROOT', tv: 0 }, SUB],
    ['non-ObjectId subject', { role: 'EMPLOYEE', tv: 0 }, 'not-an-id'],
  ])('rejects a validly signed token with %s', (_label, payload, subject) => {
    const token = jwt.sign(payload, SECRET, { subject, expiresIn: 60 });
    expectUnauthenticated(() => verifyAccessToken(token, SECRET));
  });

  it.each(['', 'garbage', 'a.b.c'])('rejects malformed input %j', (token) => {
    expectUnauthenticated(() => verifyAccessToken(token, SECRET));
  });
});
