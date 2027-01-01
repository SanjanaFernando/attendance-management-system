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

const NOW = new Date('2026-03-31T06:00:00.000Z');
const HEADER =
  'Work date,Employee code,Employee name,Employee status,Sessions,Worked (h:mm),Worked seconds,' +
  'First check-in (Asia/Kolkata),Last check-out (Asia/Kolkata),Open session,Open too long';

let admin: UserDocument;
let asha: UserDocument;
let ravi: UserDocument;

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(NOW);
  admin = (await createAdmin({ employeeCode: 'ADM-001' })).user;
  asha = (await createUser({ employeeCode: 'LT-0001', fullName: 'Asha Rao', department: 'Ops' }))
    .user;
  ravi = (
    await createUser({ employeeCode: 'LT-0002', fullName: 'Ravi, "RK" Kumar', department: 'Fin' })
  ).user;
});

const exportCsv = (query: string, who: UserDocument = admin) =>
  api(app)
    .get(`/api/v1/reports/attendance-summary/export${query}`)
    .set('Authorization', bearer(tokenFor(who, config)))
    .buffer(true)
    .parse((res, done) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () => done(null, text));
    });

const linesOf = (body: unknown) => (body as string).replace(/^\uFEFF/, '').split('\r\n');

describe('GET /reports/attendance-summary/export (FR-REP-03)', () => {
  it('returns a CSV attachment with the summary rows, in the report’s order', async () => {
    // Asha, 2026-03-02: 09:00–13:00 and 14:00–18:15 IST (two sessions).
    await createSession({
      employeeId: asha._id,
      checkInAt: new Date('2026-03-02T03:30:00.000Z'),
      checkOutAt: new Date('2026-03-02T07:30:00.000Z'),
    });
    await createSession({
      employeeId: asha._id,
      checkInAt: new Date('2026-03-02T08:30:00.000Z'),
      checkOutAt: new Date('2026-03-02T12:45:00.000Z'),
    });
    // Ravi, 2026-03-03: still open, started > 16 h before NOW.
    await createSession({
      employeeId: ravi._id,
      status: 'OPEN',
      checkInAt: new Date('2026-03-03T03:30:00.000Z'),
    });

    const res = await exportCsv('?from=2026-03-01&to=2026-03-31');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="attendance-summary_2026-03-01_2026-03-31.csv"',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect((res.body as string).startsWith('\uFEFF')).toBe(true);

    expect(linesOf(res.body)).toEqual([
      HEADER,
      '2026-03-03,LT-0002,"Ravi, ""RK"" Kumar",ACTIVE,1,0:00,0,2026-03-03 09:00,,yes,yes',
      '2026-03-02,LT-0001,Asha Rao,ACTIVE,2,8:15,29700,2026-03-02 09:00,2026-03-02 18:15,no,no',
      '',
    ]);
  });

  it('includes every row, not one page', async () => {
    for (let day = 1; day <= 25; day += 1) {
      const d = String(day).padStart(2, '0');
      await createSession({
        employeeId: asha._id,
        checkInAt: new Date(`2026-03-${d}T03:30:00.000Z`),
      });
    }
    const lines = linesOf((await exportCsv('?from=2026-03-01&to=2026-03-31')).body);
    expect(lines).toHaveLength(1 + 25 + 1);
  });

  it('applies the employeeId and department filters', async () => {
    await createSession({ employeeId: asha._id, checkInAt: new Date('2026-03-02T03:30:00.000Z') });
    await createSession({ employeeId: ravi._id, checkInAt: new Date('2026-03-02T03:30:00.000Z') });

    const byEmployee = linesOf(
      (await exportCsv(`?from=2026-03-01&to=2026-03-31&employeeId=${ravi._id.toString()}`)).body,
    );
    expect(byEmployee.slice(1, -1).map((l) => l.split(',')[1])).toEqual(['LT-0002']);

    const byDepartment = linesOf(
      (await exportCsv('?from=2026-03-01&to=2026-03-31&department=Ops')).body,
    );
    expect(byDepartment.slice(1, -1).map((l) => l.split(',')[1])).toEqual(['LT-0001']);
  });

  it('neutralises formula-like names (CSV injection)', async () => {
    const evil = (await createUser({ employeeCode: 'LT-0666', fullName: '=HYPERLINK("x")' })).user;
    await createSession({ employeeId: evil._id, checkInAt: new Date('2026-03-02T03:30:00.000Z') });

    const [, row] = linesOf((await exportCsv(`?from=2026-03-01&to=2026-03-31`)).body);
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('returns just the header when there is no attendance', async () => {
    expect(linesOf((await exportCsv('?from=2026-03-01&to=2026-03-31')).body)).toEqual([HEADER, '']);
  });

  it.each([
    ['missing from/to', ''],
    ['from after to', '?from=2026-03-31&to=2026-03-01'],
    ['over 366 days', '?from=2025-01-01&to=2026-03-01'],
    ['pagination params', '?from=2026-03-01&to=2026-03-31&page=1'],
    ['unknown params', '?from=2026-03-01&to=2026-03-31&format=xlsx'],
  ])('rejects %s with a 400 JSON error', async (_case, query) => {
    const res = await api(app)
      .get(`/api/v1/reports/attendance-summary/export${query}`)
      .set('Authorization', bearer(tokenFor(admin, config)));
    expect(res.status).toBe(400);
    expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('is forbidden for employees', async () => {
    const res = await api(app)
      .get('/api/v1/reports/attendance-summary/export?from=2026-03-01&to=2026-03-31')
      .set('Authorization', bearer(tokenFor(asha, config)));
    expect(res.status).toBe(403);
  });
});
