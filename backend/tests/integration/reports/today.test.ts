import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import type { UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig(); // Asia/Kolkata, MAX_SESSION_HOURS 16
const app = createApp(config);

// 2026-03-31 11:30 in Kolkata.
const NOW = new Date('2026-03-31T06:00:00.000Z');

let admin: UserDocument;

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(NOW);
  admin = (await createAdmin({ employeeCode: 'ADM-001' })).user;
});

const today = (query = '', who: UserDocument = admin) =>
  api(app)
    .get(`/api/v1/reports/today${query}`)
    .set('Authorization', bearer(tokenFor(who, config)));

interface TodayBody {
  data: {
    workDate: string;
    activeEmployees: number;
    attendedToday: number;
    currentlyCheckedIn: {
      employee: { id: string; employeeCode: string; fullName: string; status: string };
      sessionId: string;
      checkInAt: string;
      exceedsMaxDuration: boolean;
    }[];
  };
}
const dataOf = (body: unknown) => (body as TodayBody).data;

describe('GET /reports/today (FR-REP-02)', () => {
  it('returns zeros on an empty day (the admin counts as an active employee)', async () => {
    const res = await today();
    expect(res.status).toBe(200);
    expect(dataOf(res.body)).toEqual({
      workDate: '2026-03-31',
      activeEmployees: 1,
      attendedToday: 0,
      currentlyCheckedIn: [],
    });
  });

  it('counts active employees, today’s attendees and lists open sessions', async () => {
    const asha = (await createUser({ employeeCode: 'LT-0001', fullName: 'Asha Rao' })).user;
    const ravi = (await createUser({ employeeCode: 'LT-0002' })).user;
    const mira = (await createUser({ employeeCode: 'LT-0003' })).user;
    await createUser({ status: 'INACTIVE' });

    // Asha: two sessions today, one still open. Ravi: closed today. Mira: only yesterday.
    await createSession({
      employeeId: asha._id,
      checkInAt: new Date('2026-03-31T03:30:00.000Z'),
      checkOutAt: new Date('2026-03-31T04:30:00.000Z'),
    });
    const open = await createSession({
      employeeId: asha._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-31T05:00:00.000Z'),
    });
    await createSession({ employeeId: ravi._id, checkInAt: new Date('2026-03-31T03:00:00.000Z') });
    await createSession({ employeeId: mira._id, checkInAt: new Date('2026-03-30T03:00:00.000Z') });

    const data = dataOf((await today()).body);

    expect(data.activeEmployees).toBe(4);
    expect(data.attendedToday).toBe(2);
    expect(data.currentlyCheckedIn).toEqual([
      {
        employee: {
          id: asha._id.toString(),
          employeeCode: 'LT-0001',
          fullName: 'Asha Rao',
          status: 'ACTIVE',
        },
        sessionId: open._id.toString(),
        checkInAt: '2026-03-31T05:00:00.000Z',
        exceedsMaxDuration: false,
      },
    ]);
  });

  it('uses the company timezone for "today" (a 23:00 IST session yesterday is not today)', async () => {
    const asha = (await createUser()).user;
    // 2026-03-30 23:00 IST = 17:30Z on the 30th.
    await createSession({ employeeId: asha._id, checkInAt: new Date('2026-03-30T17:30:00.000Z') });
    // 2026-03-31 00:30 IST = 19:00Z on the 30th: work date is the 31st.
    const ravi = (await createUser()).user;
    await createSession({ employeeId: ravi._id, checkInAt: new Date('2026-03-30T19:00:00.000Z') });

    expect(dataOf((await today()).body).attendedToday).toBe(1);
  });

  it('lists forgotten open sessions from earlier days, oldest first, flagged past MAX_SESSION_HOURS', async () => {
    const fresh = (await createUser({ employeeCode: 'LT-0001' })).user;
    const forgotten = (await createUser({ employeeCode: 'LT-0002' })).user;
    await createSession({
      employeeId: fresh._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-31T04:00:00.000Z'),
    });
    await createSession({
      employeeId: forgotten._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-29T04:00:00.000Z'),
    });

    const data = dataOf((await today()).body);

    expect(
      data.currentlyCheckedIn.map((r) => [r.employee.employeeCode, r.exceedsMaxDuration]),
    ).toEqual([
      ['LT-0002', true],
      ['LT-0001', false],
    ]);
    // The forgotten session's employee did not attend *today*.
    expect(data.attendedToday).toBe(1);
  });

  it('flags exactly past MAX_SESSION_HOURS (16 h)', async () => {
    const atLimit = (await createUser({ employeeCode: 'LT-0001' })).user;
    const over = (await createUser({ employeeCode: 'LT-0002' })).user;
    const sixteenHours = 16 * 3_600_000;
    await createSession({
      employeeId: atLimit._id,
      status: 'OPEN',
      checkInAt: new Date(NOW.getTime() - sixteenHours),
    });
    await createSession({
      employeeId: over._id,
      status: 'OPEN',
      checkInAt: new Date(NOW.getTime() - sixteenHours - 1000),
    });

    const flags = Object.fromEntries(
      dataOf((await today()).body).currentlyCheckedIn.map((r) => [
        r.employee.employeeCode,
        r.exceedsMaxDuration,
      ]),
    );
    expect(flags).toEqual({ 'LT-0001': false, 'LT-0002': true });
  });

  it('excludes inactive employees from activeEmployees and attendedToday', async () => {
    const leaver = (await createUser()).user;
    await createSession({
      employeeId: leaver._id,
      checkInAt: new Date('2026-03-31T03:00:00.000Z'),
    });
    leaver.status = 'INACTIVE';
    await leaver.save();

    const data = dataOf((await today()).body);
    expect(data.activeEmployees).toBe(1);
    expect(data.attendedToday).toBe(0);
  });

  it('rejects query parameters with 400 and employees with 403', async () => {
    expect((await today('?workDate=2026-03-01')).status).toBe(400);
    const employee = (await createUser()).user;
    expect((await today('', employee)).status).toBe(403);
  });
});
