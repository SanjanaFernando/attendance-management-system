import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { verifyPassword } from '../../../src/lib/password.js';
import { User } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

let adminToken: string;
beforeEach(async () => {
  adminToken = tokenFor((await createAdmin()).user, config);
});

const create = (body: object) =>
  api(app).post('/api/v1/employees').set('Authorization', bearer(adminToken)).send(body);

const valid = {
  employeeCode: 'lt-0042',
  fullName: '  Asha Rao ',
  email: ' Asha.Rao@LessTaxi.Test ',
  password: 'Temp-pass-123',
};

interface ErrorBody {
  error: { code: string; details?: { path: string; message: string }[] };
}
const errorOf = (body: unknown) => (body as ErrorBody).error;

describe('POST /api/v1/employees: success', () => {
  it('creates an active employee, normalised, with Location and no secrets', async () => {
    const res = await create({
      ...valid,
      department: 'Operations',
      designation: 'Dispatcher',
      phone: '+91 98765 43210',
      joinedOn: '2026-03-01',
    });
    const data = (res.body as { data: Record<string, unknown> }).data;

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/v1/employees/${String(data.id)}`);
    expect(data).toMatchObject({
      employeeCode: 'LT-0042',
      fullName: 'Asha Rao',
      email: 'asha.rao@lesstaxi.test',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      department: 'Operations',
      designation: 'Dispatcher',
      phone: '+91 98765 43210',
      joinedOn: '2026-03-01',
      lastLoginAt: null,
      deactivatedAt: null,
    });
    expect(data).not.toHaveProperty('password');
  });

  it('stores a bcrypt hash that verifies, never the plain password', async () => {
    const res = await create(valid);
    const id = (res.body as { data: { id: string } }).data.id;

    const stored = await User.findById(id).select('+passwordHash').orFail();
    expect(stored.passwordHash).not.toBe(valid.password);
    expect(await verifyPassword(valid.password, stored.passwordHash)).toBe(true);
  });

  it('defaults optional fields to null', async () => {
    const res = await create(valid);
    expect((res.body as { data: Record<string, unknown> }).data).toMatchObject({
      department: null,
      designation: null,
      phone: null,
      joinedOn: null,
    });
  });

  it('can create an admin', async () => {
    const res = await create({ ...valid, role: 'ADMIN' });
    expect((res.body as { data: { role: string } }).data.role).toBe('ADMIN');
  });

  it('creates an account that can log in', async () => {
    await create(valid);
    const res = await api(app)
      .post('/api/v1/auth/login')
      .send({ email: 'asha.rao@lesstaxi.test', password: valid.password });
    expect(res.status).toBe(200);
  });
});

describe('POST /api/v1/employees: conflicts (EC-13, EC-14)', () => {
  it('rejects a duplicate email, ignoring case and spaces, with 409 DUPLICATE_EMAIL', async () => {
    await createUser({ email: 'asha.rao@lesstaxi.test' });
    const res = await create(valid);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('DUPLICATE_EMAIL');
  });

  it('rejects a duplicate employee code, ignoring case, with 409 DUPLICATE_EMPLOYEE_CODE', async () => {
    await createUser({ employeeCode: 'LT-0042' });
    const res = await create(valid);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('DUPLICATE_EMPLOYEE_CODE');
  });

  it('rejects the email of an inactive user (BR-05)', async () => {
    await createUser({ email: 'asha.rao@lesstaxi.test', status: 'INACTIVE' });
    expect((await create(valid)).status).toBe(409);
  });

  it('creates exactly one user under concurrent identical requests', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => create(valid)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await User.countDocuments({ email: 'asha.rao@lesstaxi.test' })).toBe(1);
  });
});

describe('POST /api/v1/employees: validation', () => {
  it.each([
    ['weak password (no digit)', { password: 'password-only' }, 'body.password'],
    ['short password', { password: 'Ab1' }, 'body.password'],
    ['invalid employee code', { employeeCode: 'has spaces' }, 'body.employeeCode'],
    ['invalid email', { email: 'nope' }, 'body.email'],
    ['too-short name', { fullName: 'A' }, 'body.fullName'],
    ['unknown role', { role: 'SUPERADMIN' }, 'body.role'],
    ['impossible date', { joinedOn: '2026-02-30' }, 'body.joinedOn'],
    ['wrong date format', { joinedOn: '01/03/2026' }, 'body.joinedOn'],
    ['bad phone', { phone: 'call me' }, 'body.phone'],
    ['empty department', { department: '   ' }, 'body.department'],
  ])('rejects %s', async (_label, override, path) => {
    const res = await create({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain(path);
  });

  it.each(['employeeCode', 'fullName', 'email', 'password'] as const)(
    'requires %s',
    async (field) => {
      const { [field]: _omitted, ...rest } = valid;
      const res = await create(rest);
      expect(res.status).toBe(400);
      expect(errorOf(res.body).details?.map((d) => d.path)).toContain(`body.${field}`);
    },
  );

  it.each([
    ['status', 'INACTIVE'],
    ['tokenVersion', 5],
    ['passwordHash', '$2b$04$x'],
    ['lastLoginAt', '2026-01-01T00:00:00.000Z'],
  ])('rejects the non-creatable field %s (mass assignment)', async (field, value) => {
    const res = await create({ ...valid, [field]: value });
    expect(res.status).toBe(400);
    expect(await User.countDocuments({ email: 'asha.rao@lesstaxi.test' })).toBe(0);
  });
});
