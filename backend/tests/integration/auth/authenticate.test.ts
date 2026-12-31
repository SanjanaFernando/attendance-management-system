import express, { Router } from 'express';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { User } from '../../../src/modules/users/user.model.js';
import { authenticate, requireAuth } from '../../../src/middleware/authenticate.js';
import { authorize } from '../../../src/middleware/authorize.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { requestContext } from '../../../src/middleware/request-context.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);
const me = (authorization?: string) => {
  const req = api(app).get('/api/v1/auth/me');
  return authorization === undefined ? req : req.set('Authorization', authorization);
};

const errorCode = (body: unknown) => (body as { error: { code: string } }).error.code;

describe('GET /api/v1/auth/me', () => {
  it('returns the current user for a valid token', async () => {
    const { user } = await createUser({ email: 'asha@lesstaxi.test', department: 'Ops' });
    const res = await me(bearer(tokenFor(user, config)));

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: expect.objectContaining({
        id: user._id.toString(),
        email: 'asha@lesstaxi.test',
        department: 'Ops',
      }) as unknown,
    });
  });

  it('works with a token obtained from the login endpoint', async () => {
    const { password } = await createUser({ email: 'real@lesstaxi.test' });
    const loginRes = await api(app)
      .post('/api/v1/auth/login')
      .send({ email: 'real@lesstaxi.test', password });
    const token = (loginRes.body as { data: { accessToken: string } }).data.accessToken;

    const res = await me(bearer(token));
    expect(res.status).toBe(200);
  });
});

describe('authenticate: rejected tokens all return 401 UNAUTHENTICATED', () => {
  it.each([
    ['no Authorization header', undefined],
    ['empty header', ''],
    ['wrong scheme', 'Basic dXNlcjpwYXNz'],
    ['Bearer without a token', 'Bearer '],
    ['lower-case scheme with junk', 'bearer abc'],
    ['malformed token', 'Bearer not.a.jwt!'],
    ['two tokens', 'Bearer a.b.c d.e.f'],
  ])('%s', async (_label, header) => {
    const res = await me(header);
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
  });

  it('expired token', async () => {
    const { user } = await createUser();
    const expired = jwt.sign(
      { role: 'EMPLOYEE', tv: 0, exp: Math.floor(Date.now() / 1000) - 5 },
      config.JWT_SECRET,
      { subject: user._id.toString() },
    );
    const res = await me(bearer(expired));
    expect(res.status).toBe(401);
  });

  it('token signed with a different secret', async () => {
    const { user } = await createUser();
    const other = testConfig({ JWT_SECRET: 'a-completely-different-secret-of-32-plus-chars' });
    const res = await me(bearer(tokenFor(user, other)));
    expect(res.status).toBe(401);
  });

  it('token for a user that does not exist', async () => {
    const { user } = await createUser();
    const token = tokenFor(user, config);
    await User.deleteOne({ _id: user._id });

    const res = await me(bearer(token));
    expect(res.status).toBe(401);
  });

  it('token issued before the user was deactivated (EC-10)', async () => {
    const { user } = await createUser();
    const token = tokenFor(user, config);
    expect((await me(bearer(token))).status).toBe(200);

    await User.updateOne({ _id: user._id }, { $set: { status: 'INACTIVE' } });
    const res = await me(bearer(token));
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
  });

  it('token issued before tokenVersion was incremented (password change, BR-13)', async () => {
    const { user } = await createUser();
    const oldToken = tokenFor(user, config);

    await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
    const updated = await User.findById(user._id).orFail();

    expect((await me(bearer(oldToken))).status).toBe(401);
    expect((await me(bearer(tokenFor(updated, config)))).status).toBe(200);
  });
});

describe('authorize: role comes from the database, not the token (EC-11)', () => {
  // A stand-in admin-only router until the real ones land (T08+).
  const adminRouter = Router();
  adminRouter.use(authenticate({ jwtSecret: config.JWT_SECRET }), authorize('ADMIN'));
  adminRouter.get('/admin-only', (req, res) => {
    res.json({ data: requireAuth(req) });
  });

  const adminApp = express();
  adminApp.use(requestContext({ logRequests: false }));
  adminApp.use(adminRouter);
  adminApp.use(errorHandler);

  const call = (token: string) =>
    api(adminApp).get('/admin-only').set('Authorization', bearer(token));

  it('allows an admin and exposes userId and role', async () => {
    const { user } = await createAdmin();
    const res = await call(tokenFor(user, config));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { userId: user._id.toString(), role: 'ADMIN' } });
  });

  it('forbids an employee with 403', async () => {
    const { user } = await createUser();
    const res = await call(tokenFor(user, config));
    expect(res.status).toBe(403);
    expect(errorCode(res.body)).toBe('FORBIDDEN');
  });

  it('forbids an admin demoted after the token was issued', async () => {
    const { user } = await createAdmin();
    const token = tokenFor(user, config); // token still says role: ADMIN
    await User.updateOne({ _id: user._id }, { $set: { role: 'EMPLOYEE' } });

    expect((await call(token)).status).toBe(403);
  });

  it('honours a promotion immediately', async () => {
    const { user } = await createUser();
    const token = tokenFor(user, config); // token says role: EMPLOYEE
    await User.updateOne({ _id: user._id }, { $set: { role: 'ADMIN' } });

    expect((await call(token)).status).toBe(200);
  });

  it('returns 401 (not 403) without a token', async () => {
    const res = await api(adminApp).get('/admin-only');
    expect(res.status).toBe(401);
  });
});
