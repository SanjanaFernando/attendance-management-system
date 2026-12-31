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

const config = testConfig(); // Asia/Kolkata
const app = createApp(config);

let employee: UserDocument;
let other: UserDocument;
let admin: UserDocument;

/** "Today" is 31 March 2026 in Kolkata throughout these tests. */
beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-03-31T06:00:00.000Z'));
  employee = (await createUser({ employeeCode: 'LT-0001', fullName: 'Asha Rao' })).user;
  other = (await createUser({ employeeCode: 'LT-0002', fullName: 'Ravi Kumar' })).user;
  admin = (await createAdmin()).user;
});

/** A session at 09:30 Kolkata time (04:00 UTC) on the given work date. */
const sessionOn = (who: UserDocument, workDate: string, status: 'OPEN' | 'CLOSED' = 'CLOSED') =>
  createSession({ employeeId: who._id, status, checkInAt: new Date(`${workDate}T04:00:00.000Z`) });

const get = (path: string, who: UserDocument) =>
  api(app)
    .get(`/api/v1${path}`)
    .set('Authorization', bearer(tokenFor(who, config)));

interface ListBody {
  data: {
    id: string;
    workDate: string;
    employeeId: string;
    status: string;
    checkInAt: string;
    employee?: Record<string, unknown>;
  }[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    from: string;
    to: string;
  };
}
const listOf = (body: unknown) => body as ListBody;
const dates = (body: unknown) => listOf(body).data.map((s) => s.workDate);
const errorOf = (body: unknown) =>
  (body as { error: { code: string; details?: { path: string; message: string }[] } }).error;

describe('GET /attendance/me (FR-ATT-05)', () => {
  it('defaults to the last 30 days ending today, newest first', async () => {
    for (const day of ['2026-02-28', '2026-03-01', '2026-03-02', '2026-03-15', '2026-03-31']) {
      await sessionOn(employee, day);
    }

    const res = await get('/attendance/me', employee);

    expect(res.status).toBe(200);
    expect(dates(res.body)).toEqual(['2026-03-31', '2026-03-15', '2026-03-02']);
    expect(listOf(res.body).meta).toEqual({
      page: 1,
      limit: 20,
      total: 3,
      totalPages: 1,
      from: '2026-03-02',
      to: '2026-03-31',
    });
  });

  it('returns only the caller’s own sessions (T1)', async () => {
    await sessionOn(employee, '2026-03-10');
    await sessionOn(other, '2026-03-10');
    await sessionOn(other, '2026-03-11');

    const res = await get('/attendance/me', employee);
    expect(listOf(res.body).data).toHaveLength(1);
    expect(listOf(res.body).data[0]!.employeeId).toBe(employee._id.toString());
  });

  it('honours an explicit inclusive range', async () => {
    for (const day of ['2026-01-09', '2026-01-10', '2026-01-20', '2026-01-21']) {
      await sessionOn(employee, day);
    }
    const res = await get('/attendance/me?from=2026-01-10&to=2026-01-20', employee);
    expect(dates(res.body)).toEqual(['2026-01-20', '2026-01-10']);
  });

  it('sorts several sessions on the same day by check-in time, newest first', async () => {
    for (const hour of ['03', '06', '09']) {
      await createSession({
        employeeId: employee._id,
        checkInAt: new Date(`2026-03-20T${hour}:00:00.000Z`),
      });
    }
    const res = await get('/attendance/me', employee);
    expect(listOf(res.body).data.map((s) => s.checkInAt)).toEqual([
      '2026-03-20T09:00:00.000Z',
      '2026-03-20T06:00:00.000Z',
      '2026-03-20T03:00:00.000Z',
    ]);
  });

  it('filters by status', async () => {
    await sessionOn(employee, '2026-03-20');
    await sessionOn(employee, '2026-03-21', 'OPEN');
    const res = await get('/attendance/me?status=OPEN', employee);
    expect(dates(res.body)).toEqual(['2026-03-21']);
  });

  it('paginates without overlap', async () => {
    for (let day = 1; day <= 25; day += 1) {
      await sessionOn(employee, `2026-03-${String(day).padStart(2, '0')}`);
    }
    const page1 = await get('/attendance/me?from=2026-03-01&limit=10&page=1', employee);
    const page3 = await get('/attendance/me?from=2026-03-01&limit=10&page=3', employee);

    expect(listOf(page3.body).meta).toMatchObject({ page: 3, total: 25, totalPages: 3 });
    expect(dates(page3.body)).toEqual([
      '2026-03-05',
      '2026-03-04',
      '2026-03-03',
      '2026-03-02',
      '2026-03-01',
    ]);
    expect(dates(page1.body).filter((d) => dates(page3.body).includes(d))).toEqual([]);
  });

  it('returns an empty page when there is nothing in range', async () => {
    const res = await get('/attendance/me', employee);
    expect(listOf(res.body).data).toEqual([]);
    expect(listOf(res.body).meta.total).toBe(0);
  });

  it.each([
    ['from after to', '?from=2026-03-10&to=2026-03-09', 'query.from'],
    ['a range over 366 days', '?from=2025-01-01&to=2026-01-02', 'query.to'],
    ['an impossible date', '?from=2026-02-30', 'query.from'],
    ['a wrong date format', '?to=31/03/2026', 'query.to'],
    ['an unknown status', '?status=PAUSED', 'query.status'],
    ['another employee (no such parameter)', `?employeeId=665f1c2ab3c4d5e6f7a8b9c0`, 'query'],
  ])('rejects %s with 400', async (_label, query, path) => {
    const res = await get(`/attendance/me${query}`, employee);
    expect(res.status).toBe(400);
    expect(errorOf(res.body).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain(path);
  });
});

describe('GET /attendance (admin, FR-ATT-06)', () => {
  it('lists every employee’s sessions with a minimal employee reference', async () => {
    await sessionOn(employee, '2026-03-20');
    await sessionOn(other, '2026-03-21');

    const res = await get('/attendance', admin);
    const body = listOf(res.body);

    expect(res.status).toBe(200);
    expect(body.meta).toMatchObject({ total: 2, from: '2026-03-02', to: '2026-03-31' });
    expect(body.data.map((s) => s.employee)).toEqual([
      {
        id: other._id.toString(),
        employeeCode: 'LT-0002',
        fullName: 'Ravi Kumar',
        status: 'ACTIVE',
      },
      {
        id: employee._id.toString(),
        employeeCode: 'LT-0001',
        fullName: 'Asha Rao',
        status: 'ACTIVE',
      },
    ]);
    // The reference carries no profile details beyond the essentials.
    expect(Object.keys(body.data[0]!.employee!).sort()).toEqual([
      'employeeCode',
      'fullName',
      'id',
      'status',
    ]);
  });

  it('filters by employee, status and range', async () => {
    await sessionOn(employee, '2026-03-10');
    await sessionOn(employee, '2026-03-12', 'OPEN');
    await sessionOn(other, '2026-03-12');

    const byEmployee = await get(`/attendance?employeeId=${employee._id.toString()}`, admin);
    expect(dates(byEmployee.body)).toEqual(['2026-03-12', '2026-03-10']);

    const open = await get('/attendance?status=OPEN', admin);
    expect(listOf(open.body).data.map((s) => s.employeeId)).toEqual([employee._id.toString()]);

    const oneDay = await get('/attendance?from=2026-03-12&to=2026-03-12', admin);
    expect(listOf(oneDay.body).meta.total).toBe(2);
  });

  it('includes deactivated employees, marked INACTIVE (BR-05)', async () => {
    await sessionOn(employee, '2026-03-20');
    await api(app)
      .post(`/api/v1/employees/${employee._id.toString()}/deactivate`)
      .set('Authorization', bearer(tokenFor(admin, config)));

    const res = await get('/attendance', admin);
    expect(listOf(res.body).data[0]!.employee).toMatchObject({ status: 'INACTIVE' });
  });

  it('returns an empty list for an employee with no sessions', async () => {
    const res = await get(`/attendance?employeeId=${other._id.toString()}`, admin);
    expect(listOf(res.body).data).toEqual([]);
  });

  it.each([
    ['an invalid employeeId', '?employeeId=nope', 'query.employeeId'],
    ['from after to', '?from=2026-03-10&to=2026-03-01', 'query.from'],
    ['limit over 100', '?limit=101', 'query.limit'],
  ])('rejects %s with 400', async (_label, query, path) => {
    const res = await get(`/attendance${query}`, admin);
    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.map((d) => d.path)).toContain(path);
  });

  it('is forbidden for employees', async () => {
    expect((await get('/attendance', employee)).status).toBe(403);
  });
});
