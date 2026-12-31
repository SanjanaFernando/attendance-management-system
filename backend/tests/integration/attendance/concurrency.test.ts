import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

let employee: UserDocument;
let token: string;

beforeEach(async () => {
  employee = (await createUser()).user;
  token = tokenFor(employee, config);
});

const checkIn = (t = token) =>
  api(app).post('/api/v1/attendance/check-in').set('Authorization', bearer(t));
const checkOut = (t = token) =>
  api(app).post('/api/v1/attendance/check-out').set('Authorization', bearer(t));

const statuses = (responses: { status: number }[]) => responses.map((r) => r.status).sort();
const openCount = () =>
  AttendanceSession.countDocuments({ employeeId: employee._id, status: 'OPEN' });

describe('concurrent attendance operations (CLAUDE.md, testing strategy §6.6)', () => {
  it('10 parallel check-ins: exactly one 201 and nine 409s, one open session (EC-03)', async () => {
    const responses = await Promise.all(Array.from({ length: 10 }, () => checkIn()));

    expect(statuses(responses)).toEqual([201, ...Array<number>(9).fill(409)]);
    for (const res of responses.filter((r) => r.status === 409)) {
      expect((res.body as { error: { code: string } }).error.code).toBe('ALREADY_CHECKED_IN');
    }
    expect(await openCount()).toBe(1);
    expect(await AttendanceSession.countDocuments()).toBe(1);
  });

  it('10 parallel check-outs: exactly one 200, the session is closed once (EC-04)', async () => {
    await checkIn();
    const responses = await Promise.all(Array.from({ length: 10 }, () => checkOut()));

    expect(statuses(responses)).toEqual([200, ...Array<number>(9).fill(409)]);
    const sessions = await AttendanceSession.find({ employeeId: employee._id });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ status: 'CLOSED', closeReason: 'EMPLOYEE' });

    // Every successful response reports the same single close.
    const closed = responses.filter((r) => r.status === 200);
    expect((closed[0]!.body as { data: { checkOutAt: string } }).data.checkOutAt).toBe(
      sessions[0]!.checkOutAt?.toISOString(),
    );
  });

  it('check-in racing check-out, 20 rounds: never more than one open session, never a 500', async () => {
    await checkIn();
    for (let round = 0; round < 20; round += 1) {
      const responses = await Promise.all([checkOut(), checkIn(), checkIn(), checkOut()]);
      for (const res of responses) expect([200, 201, 409]).toContain(res.status);
      expect(await openCount()).toBeLessThanOrEqual(1);
    }
    // Every closed session is internally consistent.
    for (const s of await AttendanceSession.find({ status: 'CLOSED' })) {
      expect(s.checkOutAt!.getTime()).toBeGreaterThanOrEqual(s.checkInAt.getTime());
      expect(s.durationSeconds).toBe(
        Math.floor((s.checkOutAt!.getTime() - s.checkInAt.getTime()) / 1000),
      );
    }
  });

  it('10 different employees checking in at once all succeed (the index is per employee)', async () => {
    const users = await Promise.all(Array.from({ length: 10 }, () => createUser()));
    const responses = await Promise.all(users.map(({ user }) => checkIn(tokenFor(user, config))));

    expect(statuses(responses)).toEqual(Array<number>(10).fill(201));
    expect(await AttendanceSession.countDocuments({ status: 'OPEN' })).toBe(10);
  });
});

describe('deactivation racing check-in (testing strategy §6.6, EC-09)', () => {
  it('closes the new session and returns 401 if the user was deactivated after authentication', async () => {
    const { user: admin } = await createAdmin();

    // Simulate the race deterministically: authenticate() has already passed, and the user is
    // deactivated just before the session insert lands.
    const originalCreate = AttendanceSession.create.bind(AttendanceSession);
    vi.spyOn(AttendanceSession, 'create').mockImplementationOnce((async (doc: unknown) => {
      await User.updateOne(
        { _id: employee._id },
        { $set: { status: 'INACTIVE', deactivatedBy: admin._id }, $inc: { tokenVersion: 1 } },
      );
      return originalCreate(doc as never);
    }) as never);

    const res = await checkIn();

    expect(res.status).toBe(401);
    expect(await openCount()).toBe(0);
    const session = await AttendanceSession.findOne({ employeeId: employee._id }).orFail();
    expect(session).toMatchObject({ status: 'CLOSED', closeReason: 'DEACTIVATION' });
    expect(session.closedBy?.toString()).toBe(admin._id.toString());
  });

  it('leaves the session open when the user is still active', async () => {
    const res = await checkIn();
    expect(res.status).toBe(201);
    expect(await openCount()).toBe(1);
  });
});
