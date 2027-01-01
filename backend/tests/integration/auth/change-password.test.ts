import { describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { verifyPassword } from '../../../src/lib/password.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createUser, DEFAULT_PASSWORD } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

const NEW_PASSWORD = 'N3w-secure-pass';

const changePassword = (token: string, body: object, target = app) =>
  api(target).patch('/api/v1/auth/me/password').set('Authorization', bearer(token)).send(body);
const me = (token: string) => api(app).get('/api/v1/auth/me').set('Authorization', bearer(token));
const login = (email: string, password: string) =>
  api(app).post('/api/v1/auth/login').send({ email, password });

const errorOf = (body: unknown) =>
  (body as { error: { code: string; details?: { path: string }[] } }).error;
const tokenOf = (body: unknown) =>
  (body as { data: { accessToken: string; tokenType: string; expiresIn: number } }).data;

async function employee(): Promise<{ user: UserDocument; token: string }> {
  const { user } = await createUser({ email: 'asha@lesstaxi.test' });
  return { user, token: tokenFor(user, config) };
}

describe('PATCH /auth/me/password: success (FR-AUTH-04)', () => {
  it('changes the password, returns a new token and revokes the old one (BR-13)', async () => {
    const { user, token } = await employee();

    const res = await changePassword(token, {
      currentPassword: DEFAULT_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const issued = tokenOf(res.body);
    expect(issued).toEqual({
      accessToken: expect.any(String) as string,
      tokenType: 'Bearer',
      expiresIn: 8 * 3600,
    });
    expect(Object.keys((res.body as { data: object }).data).sort()).toEqual(
      ['accessToken', 'expiresIn', 'tokenType'].sort(),
    );

    expect((await me(token)).status).toBe(401);
    expect((await me(issued.accessToken)).status).toBe(200);

    const stored = await User.findById(user._id).select('+passwordHash').orFail();
    expect(stored.tokenVersion).toBe(1);
    expect(await verifyPassword(NEW_PASSWORD, stored.passwordHash)).toBe(true);
  });

  it('lets the user log in with the new password and not with the old one', async () => {
    const { token } = await employee();
    await changePassword(token, { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD });

    expect((await login('asha@lesstaxi.test', NEW_PASSWORD)).status).toBe(200);
    expect((await login('asha@lesstaxi.test', DEFAULT_PASSWORD)).status).toBe(401);
  });
});

describe('PATCH /auth/me/password: failures', () => {
  it('rejects a wrong current password with 401 INVALID_CURRENT_PASSWORD and changes nothing', async () => {
    const { user, token } = await employee();

    const res = await changePassword(token, {
      currentPassword: 'Wrong-pass-1',
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('INVALID_CURRENT_PASSWORD');
    // The token still works: a wrong guess must not log the user out.
    expect((await me(token)).status).toBe(200);
    expect((await User.findById(user._id).orFail()).tokenVersion).toBe(0);
  });

  it.each([
    ['too short', 'Ab1'],
    ['no digit', 'only-letters'],
    ['no letter', '12345678'],
    ['over 72 bytes', `A1${'é'.repeat(36)}`],
  ])('rejects a weak new password (%s) with 400', async (_case, newPassword) => {
    const { token } = await employee();
    const res = await changePassword(token, { currentPassword: DEFAULT_PASSWORD, newPassword });
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain('body.newPassword');
  });

  it('rejects a new password equal to the current one with 400', async () => {
    const { token } = await employee();
    const res = await changePassword(token, {
      currentPassword: DEFAULT_PASSWORD,
      newPassword: DEFAULT_PASSWORD,
    });
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details).toEqual([
      { path: 'body.newPassword', message: 'must differ from the current password' },
    ]);
  });

  it.each([
    ['missing fields', {}],
    ['extra key', { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD, userId: 'x' }],
    ['operator object', { currentPassword: { $ne: null }, newPassword: NEW_PASSWORD }],
  ])('rejects %s with 400', async (_case, body) => {
    const { token } = await employee();
    expect((await changePassword(token, body)).status).toBe(400);
  });

  it('requires a token', async () => {
    const res = await api(app)
      .patch('/api/v1/auth/me/password')
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
  });

  it('lets exactly one of two concurrent changes win; the other gets 401', async () => {
    const { user, token } = await employee();

    const results = await Promise.all([
      changePassword(token, { currentPassword: DEFAULT_PASSWORD, newPassword: 'Winner-pass-1' }),
      changePassword(token, { currentPassword: DEFAULT_PASSWORD, newPassword: 'Winner-pass-2' }),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 401]);
    expect((await User.findById(user._id).orFail()).tokenVersion).toBe(1);
  });
});

describe('PATCH /auth/me/password: rate limiting', () => {
  const MAX = 3;
  const limitedApp = () =>
    createApp(testConfig({ LOGIN_RATE_LIMIT_MAX: String(MAX), LOGIN_RATE_LIMIT_WINDOW_MIN: '15' }));

  it('blocks a user after MAX failed attempts with 429 and Retry-After', async () => {
    const target = limitedApp();
    const { token } = await employee();
    const wrong = { currentPassword: 'Wrong-pass-1', newPassword: NEW_PASSWORD };

    for (let i = 0; i < MAX; i += 1) {
      expect((await changePassword(token, wrong, target)).status).toBe(401);
    }

    const blocked = await changePassword(
      token,
      { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD },
      target,
    );
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked.body).code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts per user: another user is not blocked', async () => {
    const target = limitedApp();
    const { token } = await employee();
    const other = await createUser();
    for (let i = 0; i < MAX; i += 1) {
      await changePassword(
        token,
        { currentPassword: 'Wrong-pass-1', newPassword: NEW_PASSWORD },
        target,
      );
    }

    const res = await changePassword(
      tokenFor(other.user, config),
      { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD },
      target,
    );
    expect(res.status).toBe(200);
  });

  it('does not count successful changes', async () => {
    const target = limitedApp();
    let { token } = await employee();
    let current = DEFAULT_PASSWORD;
    for (let i = 0; i < MAX + 1; i += 1) {
      const next = `Rotated-pass-${i}`;
      const res = await changePassword(
        token,
        { currentPassword: current, newPassword: next },
        target,
      );
      expect(res.status).toBe(200);
      token = tokenOf(res.body).accessToken;
      current = next;
    }
  });
});
