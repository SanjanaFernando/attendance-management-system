import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

let admin: UserDocument;
let adminToken: string;

beforeEach(async () => {
  admin = (await createAdmin({ email: 'boss@lesstaxi.test' })).user;
  adminToken = tokenFor(admin, config);
});

const get = (id: string) =>
  api(app).get(`/api/v1/employees/${id}`).set('Authorization', bearer(adminToken));
const patch = (id: string, body: object, token = adminToken) =>
  api(app).patch(`/api/v1/employees/${id}`).set('Authorization', bearer(token)).send(body);

const errorOf = (body: unknown) =>
  (body as { error: { code: string; details?: { path: string; message: string }[] } }).error;
const dataOf = (body: unknown) => (body as { data: Record<string, unknown> }).data;

describe('GET /api/v1/employees/:id', () => {
  it('returns the employee', async () => {
    const { user } = await createUser({ fullName: 'Asha Rao', department: 'Ops' });
    const res = await get(user._id.toString());
    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toMatchObject({
      id: user._id.toString(),
      fullName: 'Asha Rao',
      department: 'Ops',
    });
  });

  it('returns inactive employees too', async () => {
    const { user } = await createUser({ status: 'INACTIVE' });
    expect((await get(user._id.toString())).status).toBe(200);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await get('665f1c2ab3c4d5e6f7a8b9c0');
    expect(res.status).toBe(404);
    expect(errorOf(res.body).code).toBe('NOT_FOUND');
  });

  it('returns 400 for an invalid id (EC-18)', async () => {
    const res = await get('not-an-id');
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.[0]?.path).toBe('params.id');
  });
});

describe('PATCH /api/v1/employees/:id: success', () => {
  it('updates several fields and returns the new state', async () => {
    const { user } = await createUser({ fullName: 'Asha Rao' });
    const res = await patch(user._id.toString(), {
      fullName: 'Asha R. Rao',
      email: ' NEW.Asha@LessTaxi.test ',
      designation: 'Senior Dispatcher',
      department: 'Operations',
      phone: '+91 90000 00000',
      joinedOn: '2025-12-01',
    });

    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toMatchObject({
      fullName: 'Asha R. Rao',
      email: 'new.asha@lesstaxi.test',
      designation: 'Senior Dispatcher',
      department: 'Operations',
      phone: '+91 90000 00000',
      joinedOn: '2025-12-01',
    });
    const stored = await User.findById(user._id).orFail();
    expect(stored.email).toBe('new.asha@lesstaxi.test');
  });

  it('clears optional fields with null', async () => {
    const { user } = await createUser({ department: 'Ops', designation: 'X', phone: '123' });
    const res = await patch(user._id.toString(), {
      department: null,
      designation: null,
      phone: null,
      joinedOn: null,
    });
    expect(dataOf(res.body)).toMatchObject({
      department: null,
      designation: null,
      phone: null,
      joinedOn: null,
    });
  });

  it('leaves fields that were not sent unchanged', async () => {
    const { user } = await createUser({ fullName: 'Asha Rao', department: 'Ops' });
    const res = await patch(user._id.toString(), { designation: 'Lead' });
    expect(dataOf(res.body)).toMatchObject({ fullName: 'Asha Rao', department: 'Ops' });
  });

  it('promotes an employee to admin, effective immediately', async () => {
    const { user } = await createUser();
    const employeeToken = tokenFor(user, config);
    expect(
      (await get(admin._id.toString()).set('Authorization', bearer(employeeToken))).status,
    ).toBe(403);

    await patch(user._id.toString(), { role: 'ADMIN' });
    const res = await api(app)
      .get(`/api/v1/employees/${admin._id.toString()}`)
      .set('Authorization', bearer(employeeToken));
    expect(res.status).toBe(200);
  });

  it('demotes another admin when another active admin remains', async () => {
    const { user: other } = await createAdmin();
    const res = await patch(other._id.toString(), { role: 'EMPLOYEE' });
    expect(res.status).toBe(200);
    expect(dataOf(res.body).role).toBe('EMPLOYEE');
  });

  it('lets an admin update their own profile (but not their role)', async () => {
    const res = await patch(admin._id.toString(), { fullName: 'The Boss' });
    expect(res.status).toBe(200);
    expect(dataOf(res.body).fullName).toBe('The Boss');
  });

  it('accepts setting the same role (no-op)', async () => {
    expect((await patch(admin._id.toString(), { role: 'ADMIN' })).status).toBe(200);
  });
});

describe('PATCH /api/v1/employees/:id: rules and errors', () => {
  it('refuses to let an admin demote themselves (FR-EMP-09)', async () => {
    const { user: other } = await createAdmin(); // even with another admin present
    expect(other).toBeDefined();

    const res = await patch(admin._id.toString(), { role: 'EMPLOYEE' });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CANNOT_MODIFY_SELF');
    expect((await User.findById(admin._id).orFail()).role).toBe('ADMIN');
  });

  it('rejects an email already used by someone else with 409', async () => {
    await createUser({ email: 'taken@lesstaxi.test' });
    const { user } = await createUser();
    const res = await patch(user._id.toString(), { email: 'TAKEN@lesstaxi.test' });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('DUPLICATE_EMAIL');
  });

  it('returns 404 for an unknown id', async () => {
    const res = await patch('665f1c2ab3c4d5e6f7a8b9c0', { fullName: 'Nobody Here' });
    expect(res.status).toBe(404);
  });

  it('rejects an empty update', async () => {
    const { user } = await createUser();
    const res = await patch(user._id.toString(), {});
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.[0]?.message).toContain('at least one field');
  });

  it.each([
    ['employeeCode (immutable, BR-03)', { employeeCode: 'LT-9999' }],
    ['password', { password: 'New-pass-123' }],
    ['status', { status: 'INACTIVE' }],
    ['tokenVersion', { tokenVersion: 9 }],
    ['deactivatedAt', { deactivatedAt: null }],
  ])('rejects %s in the body (mass assignment)', async (_label, body) => {
    const { user } = await createUser({ employeeCode: 'LT-0001' });
    const res = await patch(user._id.toString(), body);
    expect(res.status).toBe(400);

    const stored = await User.findById(user._id).orFail();
    expect(stored).toMatchObject({ employeeCode: 'LT-0001', status: 'ACTIVE', tokenVersion: 0 });
  });

  it.each([
    ['fullName: null', { fullName: null }, 'body.fullName'],
    ['email: null', { email: null }, 'body.email'],
    ['role: null', { role: null }, 'body.role'],
    ['invalid email', { email: 'nope' }, 'body.email'],
    ['impossible date', { joinedOn: '2026-13-01' }, 'body.joinedOn'],
  ])('rejects %s', async (_label, body, path) => {
    const { user } = await createUser();
    const res = await patch(user._id.toString(), body);
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain(path);
  });
});
