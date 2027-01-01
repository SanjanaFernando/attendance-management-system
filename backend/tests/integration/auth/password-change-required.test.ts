import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser, DEFAULT_PASSWORD } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

/**
 * FR-AUTH-07 (assignment brief): an employee must change the temporary password an admin set for them
 * after their first successful login. Enforced by the API, not only the UI.
 */

const TEMP_PASSWORD = 'Temp-pass-42';
const NEW_PASSWORD = 'N3w-secure-pass';

let admin: UserDocument;
let adminToken: string;

beforeEach(async () => {
  admin = (await createAdmin({ email: 'boss@lesstaxi.test' })).user;
  adminToken = tokenFor(admin, config);
});

const asAdmin = {
  create: (body: object) =>
    api(app).post('/api/v1/employees').set('Authorization', bearer(adminToken)).send(body),
  reset: (id: string, newPassword: string) =>
    api(app)
      .post(`/api/v1/employees/${id}/reset-password`)
      .set('Authorization', bearer(adminToken))
      .send({ newPassword }),
};

const login = (email: string, password: string) =>
  api(app).post('/api/v1/auth/login').send({ email, password });
const me = (token: string) => api(app).get('/api/v1/auth/me').set('Authorization', bearer(token));
const changePassword = (token: string, currentPassword: string, newPassword: string) =>
  api(app)
    .patch('/api/v1/auth/me/password')
    .set('Authorization', bearer(token))
    .send({ currentPassword, newPassword });

interface LoginBody {
  data: { accessToken: string; user: { id: string; mustChangePassword: boolean } };
}
const loginData = (body: unknown) => (body as LoginBody).data;
const errorCode = (body: unknown) => (body as { error: { code: string } }).error.code;

/** Admin creates an employee through the API and that employee signs in with the temporary password. */
async function newEmployeeSignedIn(role: 'EMPLOYEE' | 'ADMIN' = 'EMPLOYEE') {
  const email = `${role.toLowerCase()}.new@lesstaxi.test`;
  const created = await asAdmin.create({
    employeeCode: role === 'ADMIN' ? 'LT-0901' : 'LT-0900',
    fullName: 'New Starter',
    email,
    password: TEMP_PASSWORD,
    role,
  });
  expect(created.status).toBe(201);

  const res = await login(email, TEMP_PASSWORD);
  expect(res.status).toBe(200);
  return { email, ...loginData(res.body) };
}

/** Routes a user with a pending change must not reach: one per router, plus admin-only ones. */
function blockedRequests(token: string, ownId: string) {
  const auth = (req: ReturnType<ReturnType<typeof api>['get']>) =>
    req.set('Authorization', bearer(token));
  return [
    auth(api(app).post('/api/v1/attendance/check-in')),
    auth(api(app).post('/api/v1/attendance/check-out')),
    auth(api(app).get('/api/v1/attendance/me/current')),
    auth(api(app).get('/api/v1/attendance/me')),
    auth(api(app).get('/api/v1/employees')),
    auth(api(app).get(`/api/v1/employees/${ownId}`)),
    auth(api(app).get('/api/v1/reports/today')),
  ];
}

describe('temporary password from account creation', () => {
  it('login succeeds and reports mustChangePassword: true', async () => {
    const { user } = await newEmployeeSignedIn();
    expect(user.mustChangePassword).toBe(true);
  });

  it('allows GET /auth/me, which also reports the flag', async () => {
    const { accessToken } = await newEmployeeSignedIn();
    const res = await me(accessToken);
    expect(res.status).toBe(200);
    expect((res.body as { data: { mustChangePassword: boolean } }).data.mustChangePassword).toBe(
      true,
    );
  });

  it('refuses every other route with 403 PASSWORD_CHANGE_REQUIRED', async () => {
    const { accessToken, user } = await newEmployeeSignedIn();
    for (const res of await Promise.all(blockedRequests(accessToken, user.id))) {
      expect(res.status).toBe(403);
      expect(errorCode(res.body)).toBe('PASSWORD_CHANGE_REQUIRED');
    }
  });

  it('also applies to an admin account created by another admin', async () => {
    const { accessToken, user } = await newEmployeeSignedIn('ADMIN');
    expect(user.mustChangePassword).toBe(true);
    const res = await api(app).get('/api/v1/employees').set('Authorization', bearer(accessToken));
    expect(res.status).toBe(403);
    expect(errorCode(res.body)).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('changing the password clears the flag and unlocks the app', async () => {
    const { accessToken, email } = await newEmployeeSignedIn();

    const changed = await changePassword(accessToken, TEMP_PASSWORD, NEW_PASSWORD);
    expect(changed.status).toBe(200);
    const newToken = (changed.body as { data: { accessToken: string } }).data.accessToken;

    const profile = await me(newToken);
    expect(
      (profile.body as { data: { mustChangePassword: boolean } }).data.mustChangePassword,
    ).toBe(false);
    const checkIn = await api(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', bearer(newToken));
    expect(checkIn.status).toBe(201);

    // Signing in again later does not bring the requirement back.
    const again = await login(email, NEW_PASSWORD);
    expect(loginData(again.body).user.mustChangePassword).toBe(false);
  });

  it('a wrong current password keeps the requirement in place', async () => {
    const { accessToken, email } = await newEmployeeSignedIn();

    const res = await changePassword(accessToken, 'Wrong-pass-1', NEW_PASSWORD);
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('INVALID_CURRENT_PASSWORD');
    expect((await User.findOne({ email }).orFail()).mustChangePassword).toBe(true);
  });
});

describe('temporary password from an admin reset', () => {
  it('sets the requirement again for an employee who had already changed theirs', async () => {
    const { user } = await createUser({ email: 'asha@lesstaxi.test' });
    expect(user.mustChangePassword).toBe(false);

    const reset = await asAdmin.reset(user._id.toString(), TEMP_PASSWORD);
    expect(reset.status).toBe(204);

    const res = await login('asha@lesstaxi.test', TEMP_PASSWORD);
    const { accessToken, user: dto } = loginData(res.body);
    expect(dto.mustChangePassword).toBe(true);
    const checkIn = await api(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', bearer(accessToken));
    expect(checkIn.status).toBe(403);
    expect(errorCode(checkIn.body)).toBe('PASSWORD_CHANGE_REQUIRED');
  });
});

describe('users who set their own password are not affected', () => {
  it('a seeded user (flag unset) can use the app straight away', async () => {
    const { user } = await createUser();
    const res = await login(user.email, DEFAULT_PASSWORD);
    const { accessToken, user: dto } = loginData(res.body);
    expect(dto.mustChangePassword).toBe(false);
    const checkIn = await api(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', bearer(accessToken));
    expect(checkIn.status).toBe(201);
  });

  it('a user document created before the field existed is treated as not flagged', async () => {
    const { user } = await createUser({ email: 'legacy@lesstaxi.test' });
    await User.collection.updateOne({ _id: user._id }, { $unset: { mustChangePassword: '' } });

    const res = await login('legacy@lesstaxi.test', DEFAULT_PASSWORD);
    const { accessToken, user: dto } = loginData(res.body);
    expect(dto.mustChangePassword).toBe(false);
    const current = await api(app)
      .get('/api/v1/attendance/me/current')
      .set('Authorization', bearer(accessToken));
    expect(current.status).toBe(200);
  });
});
