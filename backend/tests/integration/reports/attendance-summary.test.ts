import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { clock } from '../../../src/lib/clock.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig(); // Asia/Kolkata, MAX_SESSION_HOURS 16
const app = createApp(config);

let asha: UserDocument;
let ravi: UserDocument;
let admin: UserDocument;

const NOW = new Date('2026-03-31T06:00:00.000Z');

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(NOW);
  asha = (await createUser({ employeeCode: 'LT-0001', fullName: 'Asha Rao', department: 'Ops' }))
    .user;
  ravi = (
    await createUser({ employeeCode: 'LT-0002', fullName: 'Ravi Kumar', department: 'Finance' })
  ).user;
  admin = (await createAdmin({ employeeCode: 'ADM-001' })).user;
});

const at = (iso: string) => new Date(iso);

/** A closed session; times are UTC (Kolkata = UTC+05:30, so 03:30Z is 09:00 local). */
const closed = (who: UserDocument, from: string, to: string) =>
  createSession({ employeeId: who._id, checkInAt: at(from), checkOutAt: at(to) });
const open = (who: UserDocument, from: string) =>
  createSession({ employeeId: who._id, status: 'OPEN', checkInAt: at(from) });

const summary = (query: string, who: UserDocument = admin) =>
  api(app)
    .get(`/api/v1/reports/attendance-summary${query}`)
    .set('Authorization', bearer(tokenFor(who, config)));

interface Row {
  workDate: string;
  employee: { id: string; employeeCode: string; fullName: string; status: string };
  sessions: number;
  totalSeconds: number;
  firstCheckInAt: string;
  lastCheckOutAt: string | null;
  hasOpenSession: boolean;
  exceedsMaxDuration: boolean;
}
interface SummaryBody {
  data: Row[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    from: string;
    to: string;
    grandTotalSeconds: number;
  };
}
const bodyOf = (body: unknown) => body as SummaryBody;
const keys = (body: unknown) =>
  bodyOf(body).data.map((r) => `${r.workDate} ${r.employee.employeeCode}`);
const errorOf = (body: unknown) =>
  (body as { error: { code: string; details?: { path: string }[] } }).error;

const MARCH = '?from=2026-03-01&to=2026-03-31';

describe('GET /reports/attendance-summary: aggregation (FR-REP-01)', () => {
  it('combines several sessions per employee per day', async () => {
    await closed(asha, '2026-03-02T03:30:00.000Z', '2026-03-02T07:30:00.000Z'); // 4 h
    await closed(asha, '2026-03-02T08:00:00.000Z', '2026-03-02T12:30:00.000Z'); // 4.5 h

    const res = await summary(MARCH);

    expect(res.status).toBe(200);
    expect(bodyOf(res.body).data).toEqual([
      {
        workDate: '2026-03-02',
        employee: {
          id: asha._id.toString(),
          employeeCode: 'LT-0001',
          fullName: 'Asha Rao',
          status: 'ACTIVE',
        },
        sessions: 2,
        totalSeconds: 8.5 * 3600,
        firstCheckInAt: '2026-03-02T03:30:00.000Z',
        lastCheckOutAt: '2026-03-02T12:30:00.000Z',
        hasOpenSession: false,
        exceedsMaxDuration: false,
      },
    ]);
  });

  it('has one row per employee per day, newest day first, then by employee code', async () => {
    await closed(ravi, '2026-03-02T04:00:00.000Z', '2026-03-02T05:00:00.000Z');
    await closed(asha, '2026-03-02T04:00:00.000Z', '2026-03-02T05:00:00.000Z');
    await closed(asha, '2026-03-05T04:00:00.000Z', '2026-03-05T05:00:00.000Z');
    await closed(ravi, '2026-03-03T04:00:00.000Z', '2026-03-03T05:00:00.000Z');

    expect(keys((await summary(MARCH)).body)).toEqual([
      '2026-03-05 LT-0001',
      '2026-03-03 LT-0002',
      '2026-03-02 LT-0001',
      '2026-03-02 LT-0002',
    ]);
  });

  it('counts a session crossing midnight on its check-in work date (BR-08)', async () => {
    await closed(asha, '2026-03-01T18:20:00.000Z', '2026-03-01T18:50:00.000Z'); // 23:50 → 00:20 local
    const rows = bodyOf((await summary(MARCH)).body).data;
    expect(rows.map((r) => [r.workDate, r.totalSeconds])).toEqual([['2026-03-01', 1800]]);
  });

  it('includes only days with sessions and respects the inclusive range', async () => {
    await closed(asha, '2026-02-28T04:00:00.000Z', '2026-02-28T05:00:00.000Z');
    await closed(asha, '2026-03-01T04:00:00.000Z', '2026-03-01T05:00:00.000Z');
    await closed(asha, '2026-03-31T04:00:00.000Z', '2026-03-31T05:00:00.000Z');
    await closed(asha, '2026-04-01T04:00:00.000Z', '2026-04-01T05:00:00.000Z');

    expect(keys((await summary(MARCH)).body)).toEqual(['2026-03-31 LT-0001', '2026-03-01 LT-0001']);
  });

  it('returns no rows and zero totals for an empty range', async () => {
    const body = bodyOf((await summary(MARCH)).body);
    expect(body.data).toEqual([]);
    expect(body.meta).toMatchObject({ total: 0, totalPages: 0, grandTotalSeconds: 0 });
  });
});

describe('open sessions (BR-14)', () => {
  it('adds 0 seconds for an open session and flags the day', async () => {
    await closed(asha, '2026-03-31T00:30:00.000Z', '2026-03-31T02:30:00.000Z'); // 2 h
    await open(asha, '2026-03-31T03:00:00.000Z'); // 3 h before NOW

    const [row] = bodyOf((await summary(MARCH)).body).data;
    expect(row).toMatchObject({
      sessions: 2,
      totalSeconds: 7200,
      lastCheckOutAt: '2026-03-31T02:30:00.000Z',
      hasOpenSession: true,
      exceedsMaxDuration: false,
    });
  });

  it('flags an open session older than MAX_SESSION_HOURS (forgotten check-out)', async () => {
    await open(asha, '2026-03-30T13:00:00.000Z'); // 17 h before NOW

    const [row] = bodyOf((await summary(MARCH)).body).data;
    expect(row).toMatchObject({
      workDate: '2026-03-30',
      sessions: 1,
      totalSeconds: 0,
      lastCheckOutAt: null,
      hasOpenSession: true,
      exceedsMaxDuration: true,
    });
  });

  it('does not flag an open session just under the limit', async () => {
    await open(asha, '2026-03-30T14:00:01.000Z'); // 15 h 59 m 59 s before NOW
    expect(bodyOf((await summary(MARCH)).body).data[0]!.exceedsMaxDuration).toBe(false);
  });

  it('never flags closed sessions, however long', async () => {
    await closed(asha, '2026-03-10T00:00:00.000Z', '2026-03-11T00:00:00.000Z'); // 24 h
    expect(bodyOf((await summary(MARCH)).body).data[0]).toMatchObject({
      totalSeconds: 86_400,
      hasOpenSession: false,
      exceedsMaxDuration: false,
    });
  });
});

describe('filters', () => {
  beforeEach(async () => {
    await closed(asha, '2026-03-02T04:00:00.000Z', '2026-03-02T05:00:00.000Z');
    await closed(ravi, '2026-03-02T04:00:00.000Z', '2026-03-02T06:00:00.000Z');
  });

  it('by employeeId', async () => {
    expect(keys((await summary(`${MARCH}&employeeId=${ravi._id.toString()}`)).body)).toEqual([
      '2026-03-02 LT-0002',
    ]);
  });

  it('by exact department', async () => {
    expect(keys((await summary(`${MARCH}&department=Ops`)).body)).toEqual(['2026-03-02 LT-0001']);
    expect(keys((await summary(`${MARCH}&department=Op`)).body)).toEqual([]);
  });

  it('by employeeId and department together (both must match)', async () => {
    const both = `${MARCH}&employeeId=${ravi._id.toString()}&department=Ops`;
    expect(bodyOf((await summary(both)).body).data).toEqual([]);
  });
});

describe('history and totals', () => {
  it('includes deactivated employees, marked INACTIVE (BR-05)', async () => {
    await closed(asha, '2026-03-02T04:00:00.000Z', '2026-03-02T05:00:00.000Z');
    await User.updateOne({ _id: asha._id }, { $set: { status: 'INACTIVE' } });

    expect(bodyOf((await summary(MARCH)).body).data[0]!.employee.status).toBe('INACTIVE');
  });

  it('paginates rows, while total and grandTotalSeconds cover the whole range', async () => {
    for (let day = 1; day <= 12; day += 1) {
      const d = String(day).padStart(2, '0');
      await closed(asha, `2026-03-${d}T04:00:00.000Z`, `2026-03-${d}T05:00:00.000Z`); // 1 h each
    }

    const page2 = bodyOf((await summary(`${MARCH}&limit=5&page=2`)).body);
    expect(page2.data.map((r) => r.workDate)).toEqual([
      '2026-03-07',
      '2026-03-06',
      '2026-03-05',
      '2026-03-04',
      '2026-03-03',
    ]);
    expect(page2.meta).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
      from: '2026-03-01',
      to: '2026-03-31',
      grandTotalSeconds: 12 * 3600,
    });
  });
});

describe('validation and access', () => {
  it.each([
    ['missing from and to', '', 'query.from'],
    ['missing to', '?from=2026-03-01', 'query.to'],
    ['from after to', '?from=2026-03-10&to=2026-03-01', 'query.from'],
    ['more than 366 days', '?from=2025-01-01&to=2026-01-02', 'query.to'],
    ['an impossible date', '?from=2026-02-30&to=2026-03-31', 'query.from'],
    ['an invalid employeeId', `${MARCH}&employeeId=nope`, 'query.employeeId'],
    ['an empty department', `${MARCH}&department=`, 'query.department'],
    ['an unknown parameter', `${MARCH}&status=OPEN`, 'query'],
  ])('rejects %s with 400', async (_label, query, path) => {
    const res = await summary(query);
    expect(res.status).toBe(400);
    expect(errorOf(res.body).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain(path);
  });

  it('is forbidden for employees', async () => {
    expect((await summary(MARCH, asha)).status).toBe(403);
  });
});
