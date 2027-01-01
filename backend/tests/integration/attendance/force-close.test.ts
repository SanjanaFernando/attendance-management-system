import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import type { UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

const MISSING_ID = '665f1c2ab3c4d5e6f7a8b9c0';
const CHECK_IN = new Date('2026-04-01T03:30:00.000Z');
const NOW = new Date('2026-04-01T12:00:00.000Z');

let admin: UserDocument;
let employee: UserDocument;

beforeEach(async () => {
  admin = (await createAdmin()).user;
  employee = (await createUser({ employeeCode: 'LT-0042', fullName: 'Asha Rao' })).user;
});

const forceClose = (sessionId: string, body?: object, who: UserDocument = admin) => {
  const req = api(app)
    .post(`/api/v1/attendance/${sessionId}/force-close`)
    .set('Authorization', bearer(tokenFor(who, config)));
  return body ? req.send(body) : req;
};
const errorOf = (body: unknown) => (body as { error: { code: string } }).error;

describe('POST /attendance/:sessionId/force-close (FR-ATT-07)', () => {
  it('closes the session at server time with closeReason ADMIN and closedBy = admin', async () => {
    const session = await createSession({
      employeeId: employee._id,
      status: 'OPEN',
      checkInAt: CHECK_IN,
    });
    vi.spyOn(clock, 'now').mockReturnValue(NOW);

    const res = await forceClose(session._id.toString());

    expect(res.status).toBe(200);
    expect((res.body as { data: unknown }).data).toEqual({
      id: session._id.toString(),
      employeeId: employee._id.toString(),
      workDate: '2026-04-01',
      checkInAt: CHECK_IN.toISOString(),
      checkOutAt: NOW.toISOString(),
      status: 'CLOSED',
      durationSeconds: 8.5 * 3600,
      closeReason: 'ADMIN',
      employee: {
        id: employee._id.toString(),
        employeeCode: 'LT-0042',
        fullName: 'Asha Rao',
        status: 'ACTIVE',
      },
    });

    const stored = await AttendanceSession.findById(session._id).orFail();
    expect(stored.closedBy?.toString()).toBe(admin._id.toString());
  });

  it('lets the employee check in again afterwards', async () => {
    const session = await createSession({ employeeId: employee._id, status: 'OPEN' });
    await forceClose(session._id.toString(), {});

    const res = await api(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', bearer(tokenFor(employee, config)));
    expect(res.status).toBe(201);
  });

  it('closes a session that started days ago (forgotten check-out, EC-08)', async () => {
    const session = await createSession({
      employeeId: employee._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-28T03:30:00.000Z'),
    });
    vi.spyOn(clock, 'now').mockReturnValue(NOW);

    const res = await forceClose(session._id.toString());
    expect(res.status).toBe(200);
    expect((res.body as { data: { workDate: string } }).data.workDate).toBe('2026-03-28');
  });

  it('works on the admin’s own session', async () => {
    const session = await createSession({ employeeId: admin._id, status: 'OPEN' });
    expect((await forceClose(session._id.toString())).status).toBe(200);
  });

  it('returns 409 NO_OPEN_SESSION for an already closed session and leaves it unchanged', async () => {
    const session = await createSession({ employeeId: employee._id, checkInAt: CHECK_IN });
    const before = await AttendanceSession.findById(session._id).lean().orFail();

    const res = await forceClose(session._id.toString());

    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('NO_OPEN_SESSION');
    const after = await AttendanceSession.findById(session._id).lean().orFail();
    expect(after.checkOutAt).toEqual(before.checkOutAt);
    expect(after.closeReason).toBe('EMPLOYEE');
  });

  it('closes once when racing the employee’s own check-out', async () => {
    const session = await createSession({ employeeId: employee._id, status: 'OPEN' });
    const [admin1, admin2, own] = await Promise.all([
      forceClose(session._id.toString()),
      forceClose(session._id.toString()),
      api(app)
        .post('/api/v1/attendance/check-out')
        .set('Authorization', bearer(tokenFor(employee, config))),
    ]);
    expect([admin1.status, admin2.status, own.status].filter((s) => s === 200)).toHaveLength(1);
    expect([admin1.status, admin2.status, own.status].filter((s) => s === 409)).toHaveLength(2);
  });

  it.each([
    ['unknown session id', MISSING_ID, undefined, 404],
    ['invalid session id', 'not-an-id', undefined, 400],
    ['a client timestamp in the body', null, { checkOutAt: NOW.toISOString() }, 400],
  ] as const)('%s → %i', async (_case, id, body, status) => {
    const session = await createSession({ employeeId: employee._id, status: 'OPEN' });
    const res = await forceClose(id ?? session._id.toString(), body);
    expect(res.status).toBe(status);
    expect(await AttendanceSession.countDocuments({ status: 'OPEN' })).toBe(1);
  });

  it('is forbidden for employees, on their own session or another’s (testing §6.3)', async () => {
    const own = await createSession({ employeeId: employee._id, status: 'OPEN' });
    const other = (await createUser()).user;
    const theirs = await createSession({ employeeId: other._id, status: 'OPEN' });

    for (const id of [own._id, theirs._id]) {
      const res = await forceClose(id.toString(), undefined, employee);
      expect(res.status).toBe(403);
    }
    expect(await AttendanceSession.countDocuments({ status: 'OPEN' })).toBe(2);
  });
});
