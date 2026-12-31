import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig(); // APP_TIMEZONE defaults to Asia/Kolkata (UTC+05:30)
const app = createApp(config);

let employee: UserDocument;
let token: string;

beforeEach(async () => {
  employee = (await createUser()).user;
  token = tokenFor(employee, config);
});

/** Freezes the server clock at the given instant. */
const setNow = (iso: string) => vi.spyOn(clock, 'now').mockReturnValue(new Date(iso));

const checkIn = (body?: object, t = token) => {
  const req = api(app).post('/api/v1/attendance/check-in').set('Authorization', bearer(t));
  return body ? req.send(body) : req;
};
const checkOut = (body?: object, t = token) => {
  const req = api(app).post('/api/v1/attendance/check-out').set('Authorization', bearer(t));
  return body ? req.send(body) : req;
};
const current = (t = token) =>
  api(app).get('/api/v1/attendance/me/current').set('Authorization', bearer(t));

interface SessionBody {
  id: string;
  employeeId: string;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  status: string;
  durationSeconds: number | null;
  closeReason: string | null;
}
const dataOf = <T = SessionBody>(body: unknown) => (body as { data: T }).data;
const errorOf = (body: unknown) =>
  (body as { error: { code: string; details?: Record<string, unknown> } }).error;

describe('POST /attendance/check-in (FR-ATT-01)', () => {
  it('opens a session at server time, in the company work date', async () => {
    setNow('2026-03-02T03:32:00.000Z'); // 09:02 in Kolkata
    const res = await checkIn();

    expect(res.status).toBe(201);
    expect(dataOf(res.body)).toEqual({
      id: expect.any(String) as string,
      employeeId: employee._id.toString(),
      workDate: '2026-03-02',
      checkInAt: '2026-03-02T03:32:00.000Z',
      checkOutAt: null,
      status: 'OPEN',
      durationSeconds: null,
      closeReason: null,
    });
    expect(
      await AttendanceSession.countDocuments({ employeeId: employee._id, status: 'OPEN' }),
    ).toBe(1);
  });

  it('uses the real server clock when not stubbed', async () => {
    const before = Date.now();
    const res = await checkIn();
    const checkInAt = Date.parse(dataOf(res.body).checkInAt);
    expect(checkInAt).toBeGreaterThanOrEqual(before - 1000);
    expect(checkInAt).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('accepts an explicit empty body', async () => {
    expect((await checkIn({})).status).toBe(201);
  });

  it.each([
    ['a client timestamp', { checkInAt: '2020-01-01T00:00:00.000Z' }],
    ['a timestamp under another name', { timestamp: '2020-01-01T00:00:00.000Z' }],
    ['another employee id', { employeeId: '665f1c2ab3c4d5e6f7a8b9c0' }],
  ])('rejects %s with 400 and creates nothing (BR-07, EC-05)', async (_label, body) => {
    const res = await checkIn(body);
    expect(res.status).toBe(400);
    expect(errorOf(res.body).code).toBe('VALIDATION_ERROR');
    expect(await AttendanceSession.countDocuments()).toBe(0);
  });

  it('returns 409 ALREADY_CHECKED_IN with the open session when already checked in (EC-01)', async () => {
    const first = dataOf((await checkIn()).body);
    const res = await checkIn();

    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('ALREADY_CHECKED_IN');
    expect(errorOf(res.body).details).toEqual({ openSession: first });
  });

  it('is allowed for admins too (A-02)', async () => {
    const { user: admin } = await createAdmin();
    expect((await checkIn(undefined, tokenFor(admin, config))).status).toBe(201);
  });
});

describe('POST /attendance/check-out (FR-ATT-02)', () => {
  it('closes the open session with server time and the elapsed duration', async () => {
    setNow('2026-03-02T03:32:00.000Z');
    const opened = dataOf((await checkIn()).body);

    setNow('2026-03-02T07:30:15.000Z');
    const res = await checkOut();

    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toEqual({
      ...opened,
      checkOutAt: '2026-03-02T07:30:15.000Z',
      status: 'CLOSED',
      durationSeconds: 14_295,
      closeReason: 'EMPLOYEE',
    });

    const stored = await AttendanceSession.findById(opened.id).orFail();
    expect(stored.closedBy?.toString()).toBe(employee._id.toString());
  });

  it('returns 409 NO_OPEN_SESSION when not checked in (EC-02)', async () => {
    const res = await checkOut();
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('NO_OPEN_SESSION');
  });

  it('returns 409 on a second check-out', async () => {
    await checkIn();
    expect((await checkOut()).status).toBe(200);
    expect((await checkOut()).status).toBe(409);
  });

  it('rejects a client-supplied checkOutAt', async () => {
    await checkIn();
    const res = await checkOut({ checkOutAt: '2030-01-01T00:00:00.000Z' });
    expect(res.status).toBe(400);
    expect(await AttendanceSession.countDocuments({ status: 'OPEN' })).toBe(1);
  });

  it('records an instant check-out as 0 seconds (EC-07)', async () => {
    setNow('2026-03-02T03:32:00.000Z');
    await checkIn();
    setNow('2026-03-02T03:32:00.700Z');
    expect(dataOf((await checkOut()).body).durationSeconds).toBe(0);
  });

  it('counts a session crossing midnight on its check-in date (EC-06, BR-08)', async () => {
    setNow('2026-03-01T18:20:00.000Z'); // 23:50 on 1 March in Kolkata
    await checkIn();
    setNow('2026-03-01T18:50:00.000Z'); // 00:20 on 2 March in Kolkata
    const closed = dataOf((await checkOut()).body);

    expect(closed.workDate).toBe('2026-03-01');
    expect(closed.durationSeconds).toBe(1800);
  });

  it('can close a session that has been open for days (EC-08)', async () => {
    await createSession({
      employeeId: employee._id,
      status: 'OPEN',
      checkInAt: new Date('2026-02-27T03:00:00.000Z'),
    });
    setNow('2026-03-02T03:00:00.000Z');
    const closed = dataOf((await checkOut()).body);
    expect(closed.workDate).toBe('2026-02-27');
    expect(closed.durationSeconds).toBe(3 * 86_400);
  });
});

describe('ownership (security design T1)', () => {
  it("never closes another employee's session", async () => {
    const { user: other } = await createUser();
    await checkIn(undefined, tokenFor(other, config));

    const res = await checkOut(); // the first employee has nothing open
    expect(res.status).toBe(409);
    expect(await AttendanceSession.countDocuments({ employeeId: other._id, status: 'OPEN' })).toBe(
      1,
    );
  });

  it("is not blocked by another employee's open session", async () => {
    const { user: other } = await createUser();
    await checkIn(undefined, tokenFor(other, config));
    expect((await checkIn()).status).toBe(201);
  });
});

describe('multiple sessions per day (FR-ATT-03)', () => {
  it('supports in → out → in → out, and /me/current totals the closed time', async () => {
    setNow('2026-03-02T03:30:00.000Z');
    await checkIn();
    setNow('2026-03-02T07:30:00.000Z'); // 4 h
    await checkOut();
    setNow('2026-03-02T08:00:00.000Z');
    await checkIn();
    setNow('2026-03-02T12:30:00.000Z'); // 4.5 h
    await checkOut();

    expect(await AttendanceSession.countDocuments({ employeeId: employee._id })).toBe(2);
    const res = await current();
    expect(dataOf(res.body)).toEqual({
      openSession: null,
      today: { workDate: '2026-03-02', sessions: 2, totalSeconds: 4 * 3600 + 4.5 * 3600 },
    });
  });
});

describe('GET /attendance/me/current (FR-ATT-04)', () => {
  it('reports nothing for a new employee', async () => {
    setNow('2026-03-02T05:00:00.000Z');
    const res = await current();
    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toEqual({
      openSession: null,
      today: { workDate: '2026-03-02', sessions: 0, totalSeconds: 0 },
    });
  });

  it('returns the open session and counts it as a session but not in totalSeconds', async () => {
    setNow('2026-03-02T03:30:00.000Z');
    await checkIn();
    setNow('2026-03-02T05:00:00.000Z');
    await checkOut(); // 1.5 h
    setNow('2026-03-02T06:00:00.000Z');
    const open = dataOf((await checkIn()).body);
    setNow('2026-03-02T09:00:00.000Z');

    const data = dataOf<{ openSession: SessionBody; today: Record<string, unknown> }>(
      (await current()).body,
    );
    expect(data.openSession).toEqual(open);
    expect(data.today).toEqual({ workDate: '2026-03-02', sessions: 2, totalSeconds: 5400 });
  });

  it("reports yesterday's forgotten open session, but not in today's summary (EC-08)", async () => {
    await createSession({
      employeeId: employee._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-01T04:00:00.000Z'),
    });
    setNow('2026-03-02T05:00:00.000Z');

    const data = dataOf<{ openSession: SessionBody | null; today: Record<string, unknown> }>(
      (await current()).body,
    );
    expect(data.openSession?.workDate).toBe('2026-03-01');
    expect(data.today).toEqual({ workDate: '2026-03-02', sessions: 0, totalSeconds: 0 });
  });

  it("does not include other employees' sessions", async () => {
    const { user: other } = await createUser();
    await createSession({ employeeId: other._id, checkInAt: new Date() });
    const data = dataOf<{ today: { sessions: number } }>((await current()).body);
    expect(data.today.sessions).toBe(0);
  });

  it('rejects query parameters (no way to ask about someone else)', async () => {
    const res = await api(app)
      .get(`/api/v1/attendance/me/current?employeeId=${employee._id.toString()}`)
      .set('Authorization', bearer(token));
    expect(res.status).toBe(400);
  });
});

describe('authentication', () => {
  it.each([
    ['POST', '/api/v1/attendance/check-in'],
    ['POST', '/api/v1/attendance/check-out'],
    ['GET', '/api/v1/attendance/me/current'],
  ])('%s %s requires a token', async (method, url) => {
    const res = method === 'GET' ? await api(app).get(url) : await api(app).post(url);
    expect(res.status).toBe(401);
  });

  it('rejects an inactive user, and records nothing', async () => {
    await User.updateOne({ _id: employee._id }, { $set: { status: 'INACTIVE' } });
    expect((await checkIn()).status).toBe(401);
    expect(await AttendanceSession.countDocuments()).toBe(0);
  });
});
