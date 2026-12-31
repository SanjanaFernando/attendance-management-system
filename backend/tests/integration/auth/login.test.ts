import jwt from 'jsonwebtoken';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { verifyAccessToken } from '../../../src/lib/jwt.js';
import { User } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);
const login = (body: unknown) =>
  api(app)
    .post('/api/v1/auth/login')
    .send(body as object);

interface LoginBody {
  data: {
    accessToken: string;
    tokenType: string;
    expiresIn: number;
    user: Record<string, unknown>;
  };
}

describe('POST /api/v1/auth/login: success', () => {
  it('returns a token, its lifetime and the user, and records lastLoginAt', async () => {
    const fixedNow = new Date('2026-03-02T03:31:10.000Z');
    vi.spyOn(clock, 'now').mockReturnValue(fixedNow);
    const { user, password } = await createUser({ email: 'asha@lesstaxi.test' });

    const res = await login({ email: 'asha@lesstaxi.test', password });
    const body = res.body as LoginBody;

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(body.data.tokenType).toBe('Bearer');
    expect(body.data.expiresIn).toBe(8 * 3600);
    expect(body.data.user).toMatchObject({
      id: user._id.toString(),
      email: 'asha@lesstaxi.test',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      lastLoginAt: fixedNow.toISOString(),
    });

    const claims = verifyAccessToken(body.data.accessToken, config.JWT_SECRET);
    expect(claims).toEqual({ sub: user._id.toString(), role: 'EMPLOYEE', tv: 0 });

    const stored = await User.findById(user._id).orFail();
    expect(stored.lastLoginAt?.toISOString()).toBe(fixedNow.toISOString());
  });

  it('issues a token that expires after JWT_EXPIRES_IN', async () => {
    const { password } = await createUser({ email: 'exp@lesstaxi.test' });
    const res = await login({ email: 'exp@lesstaxi.test', password });

    const payload = jwt.decode((res.body as LoginBody).data.accessToken) as {
      iat: number;
      exp: number;
    };
    expect(payload.exp - payload.iat).toBe(8 * 3600);
  });

  it('accepts the email with different case and surrounding spaces', async () => {
    const { password } = await createUser({ email: 'asha@lesstaxi.test' });
    const res = await login({ email: '  ASHA@LessTaxi.Test ', password });
    expect(res.status).toBe(200);
  });

  it('works for admins and embeds the role', async () => {
    const { user, password } = await createAdmin({ email: 'boss@lesstaxi.test' });
    const res = await login({ email: 'boss@lesstaxi.test', password });
    const claims = verifyAccessToken((res.body as LoginBody).data.accessToken, config.JWT_SECRET);
    expect(claims.role).toBe('ADMIN');
    expect(claims.sub).toBe(user._id.toString());
  });
});

describe('POST /api/v1/auth/login: failures look identical (T10)', () => {
  it('returns the same 401 body for unknown email, wrong password and inactive user', async () => {
    const active = await createUser({ email: 'active@lesstaxi.test' });
    const inactive = await createUser({ email: 'gone@lesstaxi.test', status: 'INACTIVE' });

    const responses = await Promise.all([
      login({ email: 'nobody@lesstaxi.test', password: active.password }),
      login({ email: 'active@lesstaxi.test', password: 'Wrong-pass-1' }),
      login({ email: 'gone@lesstaxi.test', password: inactive.password }),
    ]);

    const strip = (body: unknown) => {
      const { requestId: _ignored, ...rest } = (body as { error: Record<string, unknown> }).error;
      return rest;
    };
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(strip(res.body)).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }
  });

  it('does not update lastLoginAt on failure', async () => {
    const { user } = await createUser({ email: 'active@lesstaxi.test' });
    await login({ email: 'active@lesstaxi.test', password: 'Wrong-pass-1' });
    expect((await User.findById(user._id).orFail()).lastLoginAt).toBeNull();
  });

  it('does not log the user in when the account is inactive, even with the right password', async () => {
    const { password } = await createUser({ email: 'gone@lesstaxi.test', status: 'INACTIVE' });
    const res = await login({ email: 'gone@lesstaxi.test', password });
    expect(res.body).not.toHaveProperty('data');
  });
});

describe('POST /api/v1/auth/login: validation', () => {
  it.each([
    ['missing password', { email: 'a@b.co' }, 'body.password'],
    ['missing email', { password: 'x' }, 'body.email'],
    ['invalid email', { email: 'not-an-email', password: 'x' }, 'body.email'],
    ['empty password', { email: 'a@b.co', password: '' }, 'body.password'],
    ['password over 72 bytes', { email: 'a@b.co', password: 'x'.repeat(73) }, 'body.password'],
    ['NoSQL operator as email', { email: { $ne: null }, password: 'x' }, 'body.email'],
    ['NoSQL operator as password', { email: 'a@b.co', password: { $gt: '' } }, 'body.password'],
  ])('rejects %s with 400', async (_label, body, path) => {
    const res = await login(body);
    expect(res.status).toBe(400);
    const error = (res.body as { error: { code: string; details: { path: string }[] } }).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details.map((d) => d.path)).toContain(path);
  });

  it('rejects extra fields', async () => {
    const res = await login({ email: 'a@b.co', password: 'x', role: 'ADMIN' });
    expect(res.status).toBe(400);
  });
});
