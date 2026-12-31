import mongoose, { type Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { DUPLICATE_KEY_ERROR_CODES, isDuplicateKeyError } from '../../../src/db/errors.js';
import { toAppError } from '../../../src/middleware/error-handler.js';
import {
  ATTENDANCE_INDEX,
  AttendanceSession,
} from '../../../src/modules/attendance/attendance.model.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

let employeeId: Types.ObjectId;
beforeEach(async () => {
  employeeId = (await createUser()).user._id;
});

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected the operation to fail');
}

const at = (iso: string) => new Date(iso);

describe('attendance_sessions indexes', () => {
  it('has the partial unique index on employeeId for OPEN sessions (ADR-003)', async () => {
    const indexes = await AttendanceSession.collection.indexes();
    const open = indexes.find((i) => i.name === ATTENDANCE_INDEX.openSessionPerEmployee);

    expect(open).toMatchObject({
      key: { employeeId: 1 },
      unique: true,
      partialFilterExpression: { status: 'OPEN' },
    });
  });

  it('has the history and date-range indexes', async () => {
    const byName = new Map(
      (await AttendanceSession.collection.indexes()).map((i) => [i.name, i.key]),
    );
    expect(byName.get(ATTENDANCE_INDEX.employeeHistory)).toEqual({
      employeeId: 1,
      workDate: -1,
      checkInAt: -1,
    });
    expect(byName.get(ATTENDANCE_INDEX.dateRange)).toEqual({ workDate: -1, checkInAt: -1 });
  });

  it('maps the unique index name to ALREADY_CHECKED_IN in the error catalogue', () => {
    expect(DUPLICATE_KEY_ERROR_CODES[ATTENDANCE_INDEX.openSessionPerEmployee]).toBe(
      'ALREADY_CHECKED_IN',
    );
  });
});

describe('one OPEN session per employee (BR-06)', () => {
  it('rejects a second OPEN session with E11000, mapped to ALREADY_CHECKED_IN', async () => {
    await createSession({ employeeId, status: 'OPEN' });
    const err = await rejectionOf(createSession({ employeeId, status: 'OPEN' }));

    expect(isDuplicateKeyError(err, ATTENDANCE_INDEX.openSessionPerEmployee)).toBe(true);
    expect(toAppError(err).code).toBe('ALREADY_CHECKED_IN');
    expect(toAppError(err).status).toBe(409);
  });

  it('allows exactly one of many concurrent OPEN inserts (EC-03)', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => createSession({ employeeId, status: 'OPEN' })),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await AttendanceSession.countDocuments({ employeeId, status: 'OPEN' })).toBe(1);
  });

  it('allows many CLOSED sessions per employee and day (FR-ATT-03)', async () => {
    for (const hour of ['03', '06', '09']) {
      await createSession({ employeeId, checkInAt: at(`2026-03-02T${hour}:00:00.000Z`) });
    }
    await createSession({ employeeId, status: 'OPEN', checkInAt: at('2026-03-02T11:00:00.000Z') });
    expect(await AttendanceSession.countDocuments({ employeeId, workDate: '2026-03-02' })).toBe(4);
  });

  it('allows a new OPEN session once the previous one is closed', async () => {
    const first = await createSession({ employeeId, status: 'OPEN' });
    const checkOutAt = new Date(first.checkInAt.getTime() + 1000);
    await AttendanceSession.updateOne(
      { _id: first._id },
      {
        $set: {
          status: 'CLOSED',
          checkOutAt,
          durationSeconds: 1,
          closeReason: 'EMPLOYEE',
          closedBy: employeeId,
        },
      },
    );

    await expect(createSession({ employeeId, status: 'OPEN' })).resolves.toBeDefined();
  });

  it('applies per employee: different employees can each have an OPEN session', async () => {
    const others = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all(
      [employeeId, ...others.map((o) => o.user._id)].map((id) =>
        createSession({ employeeId: id, status: 'OPEN' }),
      ),
    );
    expect(await AttendanceSession.countDocuments({ status: 'OPEN' })).toBe(4);
  });
});

describe('session consistency rules', () => {
  const checkInAt = at('2026-03-02T03:32:00.000Z');
  const checkOutAt = at('2026-03-02T07:30:15.000Z');
  const closedFields = {
    status: 'CLOSED' as const,
    checkInAt,
    workDate: '2026-03-02',
    checkOutAt,
    durationSeconds: 14_295,
    closeReason: 'EMPLOYEE' as const,
  };

  it('stores defaults for an OPEN session', async () => {
    const session = await createSession({ employeeId, status: 'OPEN', checkInAt });
    expect(session).toMatchObject({
      status: 'OPEN',
      workDate: '2026-03-02',
      checkOutAt: null,
      durationSeconds: null,
      closeReason: null,
      closedBy: null,
    });
  });

  it('derives workDate in the company timezone (late UTC evening is the next day in Kolkata)', async () => {
    const session = await createSession({
      employeeId,
      checkInAt: at('2026-03-01T19:00:00.000Z'),
    });
    expect(session.workDate).toBe('2026-03-02');
  });

  it('accepts a consistent CLOSED session', async () => {
    await expect(AttendanceSession.create({ employeeId, ...closedFields })).resolves.toBeDefined();
  });

  it.each([
    ['OPEN with checkOutAt', { status: 'OPEN', checkOutAt }, 'checkOutAt'],
    ['OPEN with durationSeconds', { status: 'OPEN', durationSeconds: 5 }, 'durationSeconds'],
    ['OPEN with closeReason', { status: 'OPEN', closeReason: 'ADMIN' }, 'closeReason'],
    ['CLOSED without checkOutAt', { checkOutAt: null }, 'checkOutAt'],
    ['CLOSED without closeReason', { closeReason: null }, 'closeReason'],
    ['CLOSED with wrong duration', { durationSeconds: 10 }, 'durationSeconds'],
    [
      'CLOSED with checkOutAt before checkInAt',
      { checkOutAt: at('2026-03-02T03:00:00.000Z') },
      'checkOutAt',
    ],
    ['negative duration', { durationSeconds: -1 }, 'durationSeconds'],
    ['unknown status', { status: 'PAUSED' }, 'status'],
    ['unknown closeReason', { closeReason: 'TIMEOUT' }, 'closeReason'],
    ['malformed workDate', { workDate: '02/03/2026' }, 'workDate'],
  ])('rejects %s', async (_label, override, path) => {
    const err = await rejectionOf(
      // Deliberately invalid input, so it bypasses the compile-time types.
      AttendanceSession.create({ employeeId, ...closedFields, ...override } as never),
    );
    expect(err).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(Object.keys((err as mongoose.Error.ValidationError).errors)).toContain(path);
  });

  it('rejects unknown fields (strict: throw)', async () => {
    const err = await rejectionOf(
      AttendanceSession.create({ employeeId, ...closedFields, note: 'hi' } as never),
    );
    expect(err).toBeInstanceOf(mongoose.Error.StrictModeError);
  });

  it.each(['employeeId', 'checkInAt', 'workDate'] as const)('keeps %s immutable', async (path) => {
    const session = await createSession({ employeeId, status: 'OPEN', checkInAt });
    const changes = {
      employeeId: (await createUser()).user._id,
      checkInAt: at('2020-01-01T00:00:00.000Z'),
      workDate: '2020-01-01',
    };
    await AttendanceSession.updateOne(
      { _id: session._id },
      { $set: { [path]: changes[path] } },
    ).catch(() => undefined);

    const reloaded = await AttendanceSession.findById(session._id).orFail();
    expect(reloaded[path]).toEqual(session[path]);
  });
});

describe('query plans use the designed indexes', () => {
  /** Collects every index name used anywhere in the winning plan. */
  function indexNames(plan: unknown, found = new Set<string>()): Set<string> {
    if (plan && typeof plan === 'object') {
      const node = plan as Record<string, unknown>;
      if (typeof node.indexName === 'string') found.add(node.indexName);
      for (const value of Object.values(node)) indexNames(value, found);
    }
    return found;
  }

  async function winningIndexes(query: () => mongoose.Query<unknown, unknown>) {
    const explained = (await query().explain('queryPlanner')) as {
      queryPlanner: { winningPlan: unknown };
    };
    return indexNames(explained.queryPlanner.winningPlan);
  }

  beforeEach(async () => {
    const others = await Promise.all([createUser(), createUser()]);
    for (const id of [employeeId, ...others.map((o) => o.user._id)]) {
      for (let day = 1; day <= 5; day += 1) {
        await createSession({
          employeeId: id,
          checkInAt: at(`2026-03-0${day}T04:00:00.000Z`),
        });
      }
    }
  });

  it('own history (employee + date range, newest first) uses employee_workdate_checkin', async () => {
    const used = await winningIndexes(() =>
      AttendanceSession.find({
        employeeId,
        workDate: { $gte: '2026-03-02', $lte: '2026-03-04' },
      }).sort({ workDate: -1, checkInAt: -1 }),
    );
    expect(used).toContain(ATTENDANCE_INDEX.employeeHistory);
  });

  it('admin date range across employees uses workdate_checkin', async () => {
    const used = await winningIndexes(() =>
      AttendanceSession.find({ workDate: { $gte: '2026-03-02', $lte: '2026-03-04' } }).sort({
        workDate: -1,
        checkInAt: -1,
      }),
    );
    expect(used).toContain(ATTENDANCE_INDEX.dateRange);
  });
});
