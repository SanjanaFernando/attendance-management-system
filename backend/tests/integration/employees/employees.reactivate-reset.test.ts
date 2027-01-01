import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { verifyPassword } from '../../../src/lib/password.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import {
  createAdmin,
  createSession,
  createUser,
  DEFAULT_PASSWORD,
} from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

const MISSING_ID = '665f1c2ab3c4d5e6f7a8b9c0';
const TEMP_PASSWORD = 'Temp-pass-456';

let admin: UserDocument;
let adminToken: string;
let employee: UserDocument;

beforeEach(async () => {
  admin = (await createAdmin({ email: 'boss@lesstaxi.test' })).user;
  adminToken = tokenFor(admin, config);
  employee = (await createUser({ email: 'asha@lesstaxi.test' })).user;
});

const post = (path: string, body?: object, token = adminToken) => {
  const req = api(app).post(`/api/v1/employees${path}`).set('Authorization', bearer(token));
  return body ? req.send(body) : req;
};
const reactivate = (id: string, body?: object) => post(`/${id}/reactivate`, body);
const resetPassword = (id: string, body: object, token?: string) =>
  post(`/${id}/reset-password`, body, token);
const deactivate = (id: string) => post(`/${id}/deactivate`);
const login = (email: string, password: string) =>
  api(app).post('/api/v1/auth/login').send({ email, password });
const me = (token: string) => api(app).get('/api/v1/auth/me').set('Authorization', bearer(token));

const errorOf = (body: unknown) => (body as { error: { code: string } }).error;
const dataOf = (body: unknown) => (body as { data: Record<string, unknown> }).data;

describe('POST /employees/:id/reactivate (FR-EMP-07, EC-19)', () => {
  it('reactivates a deactivated employee, clears deactivatedAt and lets them log in again', async () => {
    vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-04-01T10:00:00.000Z'));
    const oldToken = tokenFor(employee, config);
    expect((await deactivate(employee._id.toString())).status).toBe(200);

    const res = await reactivate(employee._id.toString());

    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toMatchObject({
      id: employee._id.toString(),
      status: 'ACTIVE',
      deactivatedAt: null,
    });
    const stored = await User.findById(employee._id).orFail();
    expect(stored.deactivatedBy).toBeNull();
    // Tokens issued before deactivation stay revoked.
    expect(stored.tokenVersion).toBe(1);
    expect((await me(oldToken)).status).toBe(401);

    expect((await login('asha@lesstaxi.test', DEFAULT_PASSWORD)).status).toBe(200);
  });

  it('keeps their history and starts them with no open session', async () => {
    await createSession({ employeeId: employee._id, status: 'OPEN' });
    await deactivate(employee._id.toString());

    expect((await reactivate(employee._id.toString(), {})).status).toBe(200);

    expect(await AttendanceSession.countDocuments({ employeeId: employee._id })).toBe(1);
    expect(
      await AttendanceSession.countDocuments({ employeeId: employee._id, status: 'OPEN' }),
    ).toBe(0);
  });

  it('returns 409 ALREADY_ACTIVE for an active employee', async () => {
    const res = await reactivate(employee._id.toString());
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('ALREADY_ACTIVE');
  });

  it('returns 409 ALREADY_ACTIVE when an admin reactivates themselves', async () => {
    expect(errorOf((await reactivate(admin._id.toString())).body).code).toBe('ALREADY_ACTIVE');
  });

  it('reactivates once under concurrent requests', async () => {
    await deactivate(employee._id.toString());
    const results = await Promise.all(
      Array.from({ length: 5 }, () => reactivate(employee._id.toString())),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
  });

  it.each([
    ['unknown id', MISSING_ID, undefined, 404],
    ['invalid id', 'not-an-id', undefined, 400],
    ['non-empty body', null, { status: 'ACTIVE' }, 400],
  ] as const)('%s → %i', async (_case, id, body, status) => {
    const res = await reactivate(id ?? employee._id.toString(), body);
    expect(res.status).toBe(status);
  });
});

describe('POST /employees/:id/reset-password (FR-EMP-08)', () => {
  it('sets the new password, revokes old tokens and returns 204 with no body', async () => {
    const oldToken = tokenFor(employee, config);

    const res = await resetPassword(employee._id.toString(), { newPassword: TEMP_PASSWORD });

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await me(oldToken)).status).toBe(401);
    expect((await login('asha@lesstaxi.test', TEMP_PASSWORD)).status).toBe(200);
    expect((await login('asha@lesstaxi.test', DEFAULT_PASSWORD)).status).toBe(401);

    const stored = await User.findById(employee._id).select('+passwordHash').orFail();
    expect(stored.tokenVersion).toBe(1);
    expect(await verifyPassword(TEMP_PASSWORD, stored.passwordHash)).toBe(true);
  });

  it('works on an inactive employee, who still cannot log in until reactivated', async () => {
    await deactivate(employee._id.toString());

    expect(
      (await resetPassword(employee._id.toString(), { newPassword: TEMP_PASSWORD })).status,
    ).toBe(204);
    expect((await login('asha@lesstaxi.test', TEMP_PASSWORD)).status).toBe(401);

    await reactivate(employee._id.toString());
    expect((await login('asha@lesstaxi.test', TEMP_PASSWORD)).status).toBe(200);
  });

  it('can reset another admin', async () => {
    const other = (await createAdmin()).user;
    expect((await resetPassword(other._id.toString(), { newPassword: TEMP_PASSWORD })).status).toBe(
      204,
    );
  });

  it('refuses the caller’s own account with 409 CANNOT_MODIFY_SELF and changes nothing', async () => {
    const res = await resetPassword(admin._id.toString(), { newPassword: TEMP_PASSWORD });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CANNOT_MODIFY_SELF');
    expect((await me(adminToken)).status).toBe(200);
  });

  it.each([
    ['weak password', { newPassword: 'weak' }],
    ['missing password', {}],
    ['extra key', { newPassword: TEMP_PASSWORD, tokenVersion: 0 }],
  ])('rejects %s with 400', async (_case, body) => {
    expect((await resetPassword(employee._id.toString(), body)).status).toBe(400);
  });

  it('returns 404 for an unknown employee and 400 for an invalid id', async () => {
    expect((await resetPassword(MISSING_ID, { newPassword: TEMP_PASSWORD })).status).toBe(404);
    expect((await resetPassword('nope', { newPassword: TEMP_PASSWORD })).status).toBe(400);
  });
});
