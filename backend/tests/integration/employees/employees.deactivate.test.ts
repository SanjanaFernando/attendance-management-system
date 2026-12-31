import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { AppError } from '../../../src/lib/errors.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { deactivateEmployee } from '../../../src/modules/users/users.service.js';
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

let admin: UserDocument;
let adminToken: string;
let employee: UserDocument;

beforeEach(async () => {
  admin = (await createAdmin({ email: 'boss@lesstaxi.test' })).user;
  adminToken = tokenFor(admin, config);
  employee = (await createUser({ email: 'asha@lesstaxi.test' })).user;
});

const deactivate = (id: string, body?: object, token = adminToken) => {
  const req = api(app)
    .post(`/api/v1/employees/${id}/deactivate`)
    .set('Authorization', bearer(token));
  return body ? req.send(body) : req;
};

interface DeactivateBody {
  data: {
    employee: Record<string, unknown>;
    closedSession: Record<string, unknown> | null;
  };
}
const dataOf = (body: unknown) => (body as DeactivateBody).data;
const errorOf = (body: unknown) => (body as { error: { code: string } }).error;
const openSessions = (id = employee._id) =>
  AttendanceSession.countDocuments({ employeeId: id, status: 'OPEN' });

describe('POST /employees/:id/deactivate: success (FR-EMP-06)', () => {
  it('deactivates, records who and when, and revokes tokens', async () => {
    vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-04-01T10:00:00.000Z'));

    const res = await deactivate(employee._id.toString());

    expect(res.status).toBe(200);
    expect(dataOf(res.body).employee).toMatchObject({
      id: employee._id.toString(),
      status: 'INACTIVE',
      deactivatedAt: '2026-04-01T10:00:00.000Z',
    });
    expect(dataOf(res.body).closedSession).toBeNull();

    const stored = await User.findById(employee._id).orFail();
    expect(stored.deactivatedBy?.toString()).toBe(admin._id.toString());
    expect(stored.tokenVersion).toBe(1);
  });

  it('accepts an explicit empty body', async () => {
    expect((await deactivate(employee._id.toString(), {})).status).toBe(200);
  });

  it('closes an open session with closeReason DEACTIVATION (EC-09)', async () => {
    await createSession({
      employeeId: employee._id,
      status: 'OPEN',
      checkInAt: new Date('2026-04-01T04:00:00.000Z'),
    });
    vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-04-01T10:00:00.000Z'));

    const res = await deactivate(employee._id.toString());

    expect(dataOf(res.body).closedSession).toMatchObject({
      employeeId: employee._id.toString(),
      status: 'CLOSED',
      checkOutAt: '2026-04-01T10:00:00.000Z',
      durationSeconds: 6 * 3600,
      closeReason: 'DEACTIVATION',
    });
    expect(await openSessions()).toBe(0);
    const closed = await AttendanceSession.findOne({ employeeId: employee._id }).orFail();
    expect(closed.closedBy?.toString()).toBe(admin._id.toString());
  });

  it("leaves other employees' sessions alone", async () => {
    const { user: other } = await createUser();
    await createSession({ employeeId: other._id, status: 'OPEN' });

    await deactivate(employee._id.toString());
    expect(await openSessions(other._id)).toBe(1);
  });

  it('preserves attendance history and the employee record (BR-05)', async () => {
    for (const day of ['01', '02', '03']) {
      await createSession({
        employeeId: employee._id,
        checkInAt: new Date(`2026-03-${day}T04:00:00.000Z`),
      });
    }

    await deactivate(employee._id.toString());

    expect(await AttendanceSession.countDocuments({ employeeId: employee._id })).toBe(3);
    const res = await api(app)
      .get(`/api/v1/employees/${employee._id.toString()}`)
      .set('Authorization', bearer(adminToken));
    expect(res.status).toBe(200);
    expect((res.body as { data: { status: string } }).data.status).toBe('INACTIVE');
  });

  it('deactivates another admin while an active admin remains', async () => {
    const { user: otherAdmin } = await createAdmin();
    const res = await deactivate(otherAdmin._id.toString());
    expect(res.status).toBe(200);
  });
});

describe('after deactivation (FR-AUTH-02, EC-10)', () => {
  it("rejects the user's existing token everywhere", async () => {
    const token = tokenFor(employee, config);
    expect((await api(app).get('/api/v1/auth/me').set('Authorization', bearer(token))).status).toBe(
      200,
    );

    await deactivate(employee._id.toString());

    const me = await api(app).get('/api/v1/auth/me').set('Authorization', bearer(token));
    const checkIn = await api(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', bearer(token));
    expect(me.status).toBe(401);
    expect(checkIn.status).toBe(401);
    expect(await AttendanceSession.countDocuments({ employeeId: employee._id })).toBe(0);
  });

  it('prevents logging in again, with the generic error', async () => {
    await deactivate(employee._id.toString());
    const res = await api(app)
      .post('/api/v1/auth/login')
      .send({ email: 'asha@lesstaxi.test', password: DEFAULT_PASSWORD });
    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
  });

  it('keeps the email reserved (ADR-007)', async () => {
    await deactivate(employee._id.toString());
    const res = await api(app)
      .post('/api/v1/employees')
      .set('Authorization', bearer(adminToken))
      .send({
        employeeCode: 'LT-9000',
        fullName: 'New Person',
        email: 'asha@lesstaxi.test',
        password: 'Temp-pass-123',
      });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('DUPLICATE_EMAIL');
  });
});

describe('POST /employees/:id/deactivate: rules and errors', () => {
  it('returns 409 ALREADY_INACTIVE for an inactive employee', async () => {
    await deactivate(employee._id.toString());
    const res = await deactivate(employee._id.toString());
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('ALREADY_INACTIVE');
    expect((await User.findById(employee._id).orFail()).tokenVersion).toBe(1);
  });

  it('closes a leftover open session even when already inactive (completes a half-done deactivation)', async () => {
    // Simulates a deactivation that failed after step 1 (INACTIVE) but before step 2 (close session).
    await User.updateOne({ _id: employee._id }, { $set: { status: 'INACTIVE' } });
    await createSession({ employeeId: employee._id, status: 'OPEN' });

    const res = await deactivate(employee._id.toString());

    expect(res.status).toBe(409);
    expect(await openSessions()).toBe(0);
    const session = await AttendanceSession.findOne({ employeeId: employee._id }).orFail();
    expect(session.closeReason).toBe('DEACTIVATION');
  });

  it('refuses to let an admin deactivate themselves (FR-EMP-09)', async () => {
    await createAdmin(); // even with another admin present
    const res = await deactivate(admin._id.toString());
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CANNOT_MODIFY_SELF');
    expect((await User.findById(admin._id).orFail()).status).toBe('ACTIVE');
  });

  it('returns 404 for an unknown id and 400 for an invalid one', async () => {
    expect((await deactivate('665f1c2ab3c4d5e6f7a8b9c0')).status).toBe(404);
    expect((await deactivate('not-an-id')).status).toBe(400);
  });

  it.each([
    ['a reason', { reason: 'left the company' }],
    ['a backdated time', { deactivatedAt: '2020-01-01T00:00:00.000Z' }],
  ])('rejects a body with %s', async (_label, body) => {
    const res = await deactivate(employee._id.toString(), body);
    expect(res.status).toBe(400);
    expect((await User.findById(employee._id).orFail()).status).toBe('ACTIVE');
  });

  it('is forbidden for employees, who cannot deactivate even themselves', async () => {
    const employeeToken = tokenFor(employee, config);
    const res = await deactivate(employee._id.toString(), undefined, employeeToken);
    expect(res.status).toBe(403);
  });
});

describe('deactivateEmployee: last active admin guard (BR-12)', () => {
  it('refuses to deactivate the only active admin (race safety net, called directly)', async () => {
    const { user: formerAdmin } = await createAdmin({ status: 'INACTIVE' });
    // `admin` (from beforeEach) is now the only ACTIVE admin; the caller is an inactive former admin.

    const err: unknown = await deactivateEmployee(admin._id.toString(), {
      userId: formerAdmin._id.toString(),
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('LAST_ADMIN');
    expect((await User.findById(admin._id).orFail()).status).toBe('ACTIVE');
  });
});

describe('concurrency', () => {
  it('5 parallel deactivations: one 200, four 409, tokenVersion incremented once', async () => {
    await createSession({ employeeId: employee._id, status: 'OPEN' });
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => deactivate(employee._id.toString())),
    );

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    expect((await User.findById(employee._id).orFail()).tokenVersion).toBe(1);
    expect(await openSessions()).toBe(0);
  });

  it('deactivation racing check-ins (end to end): never leaves an inactive user with an open session', async () => {
    for (let round = 0; round < 15; round += 1) {
      const { user } = await createUser();
      const token = tokenFor(user, config);
      const checkIn = () =>
        api(app).post('/api/v1/attendance/check-in').set('Authorization', bearer(token));

      const responses = await Promise.all([
        checkIn(),
        deactivate(user._id.toString()),
        checkIn(),
        checkIn(),
      ]);

      for (const res of responses) expect([200, 201, 401, 409]).toContain(res.status);
      expect((await User.findById(user._id).orFail()).status).toBe('INACTIVE');
      expect(await openSessions(user._id)).toBe(0);
    }
  });
});
