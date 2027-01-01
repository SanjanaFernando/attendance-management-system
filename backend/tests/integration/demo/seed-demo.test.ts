import { describe, expect, it } from 'vitest';
import { toWorkDate } from '../../../src/lib/time.js';
import { verifyPassword } from '../../../src/lib/password.js';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_EMPLOYEES,
  parseSeedDemoInput,
  seedDemo,
  SeedDemoError,
  type SeedDemoOptions,
} from '../../../src/modules/demo/seed-demo.js';
import { User } from '../../../src/modules/users/user.model.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser, TEST_BCRYPT_COST } from '../../helpers/factories.js';

useTestDatabase();

const TZ = 'Asia/Kolkata';
// A Friday, 11:00 in Asia/Kolkata.
const NOW = new Date('2027-01-01T05:30:00.000Z');
const input = parseSeedDemoInput({ SEED_DEMO_PASSWORD: 'Demo-pass-2027' });
const options = (overrides: Partial<SeedDemoOptions> = {}): SeedDemoOptions => ({
  bcryptCost: TEST_BCRYPT_COST,
  timeZone: TZ,
  nodeEnv: 'development',
  now: NOW,
  ...overrides,
});

describe('parseSeedDemoInput', () => {
  it('rejects a weak or missing password without echoing it', () => {
    expect(() => parseSeedDemoInput({})).toThrow(SeedDemoError);
    try {
      parseSeedDemoInput({ SEED_DEMO_PASSWORD: 'weakpass' });
      expect.unreachable();
    } catch (err) {
      expect((err as Error).message).toContain('SEED_DEMO_PASSWORD');
      expect((err as Error).message).not.toContain('weakpass');
    }
  });
});

describe('seedDemo (T27)', () => {
  it('creates the demo employees with a hashed password and their sessions', async () => {
    const { user: admin } = await createAdmin();
    const result = await seedDemo(input, options());

    expect(result.usersCreated).toBe(DEMO_EMPLOYEES.length);
    expect(result.usersExisting).toBe(0);
    expect(result.sessionsCreated).toBeGreaterThan(50);

    const users = await User.find({ email: { $regex: `@${DEMO_EMAIL_DOMAIN}$` } }).select(
      '+passwordHash',
    );
    expect(users).toHaveLength(DEMO_EMPLOYEES.length);
    expect(users.every((u) => u.role === 'EMPLOYEE')).toBe(true);
    expect(await verifyPassword('Demo-pass-2027', users[0]!.passwordHash)).toBe(true);

    const inactive = users.filter((u) => u.status === 'INACTIVE');
    expect(inactive).toHaveLength(1);
    expect(inactive[0]!.deactivatedBy?.toString()).toBe(admin._id.toString());
    // History is kept after deactivation (BR-10), and the inactive user has no open session.
    expect(
      await AttendanceSession.countDocuments({ employeeId: inactive[0]!._id }),
    ).toBeGreaterThan(0);
    expect(
      await AttendanceSession.exists({ employeeId: inactive[0]!._id, status: 'OPEN' }),
    ).toBeNull();
  });

  it('produces valid, non-overlapping sessions, none in the future', async () => {
    await seedDemo(input, options());
    const sessions = await AttendanceSession.find().sort({ employeeId: 1, checkInAt: 1 }).lean();

    const byEmployee = new Map<string, typeof sessions>();
    for (const s of sessions) {
      expect(s.workDate).toBe(toWorkDate(s.checkInAt, TZ));
      expect(s.checkInAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      if (s.checkOutAt) expect(s.checkOutAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      const list = byEmployee.get(s.employeeId.toString()) ?? [];
      list.push(s);
      byEmployee.set(s.employeeId.toString(), list);
    }
    for (const list of byEmployee.values()) {
      expect(list.filter((s) => s.status === 'OPEN').length).toBeLessThanOrEqual(1);
      for (let i = 1; i < list.length; i++) {
        expect(list[i - 1]!.checkOutAt!.getTime()).toBeLessThanOrEqual(
          list[i]!.checkInAt.getTime(),
        );
      }
    }
    // Weekends are skipped: 2026-12-26 and 2026-12-27 are a Saturday and Sunday.
    expect(sessions.some((s) => s.workDate === '2026-12-26' || s.workDate === '2026-12-27')).toBe(
      false,
    );
    // Multiple sessions per day exist (BR-05), and today has open sessions plus one stale one (> 16 h).
    const open = sessions.filter((s) => s.status === 'OPEN');
    expect(open).toHaveLength(4);
    expect(open.some((s) => NOW.getTime() - s.checkInAt.getTime() > 16 * 3_600_000)).toBe(true);
  });

  it('is idempotent: a second run adds nothing and keeps the existing data', async () => {
    const first = await seedDemo(input, options());
    const userCount = await User.countDocuments();
    const sessionCount = await AttendanceSession.countDocuments();

    const second = await seedDemo(
      parseSeedDemoInput({ SEED_DEMO_PASSWORD: 'Other-pass-99' }),
      options({ now: new Date(NOW.getTime() + 86_400_000) }),
    );

    expect(second).toEqual({
      usersCreated: 0,
      usersExisting: DEMO_EMPLOYEES.length,
      sessionsCreated: 0,
      usersWithExistingSessions: DEMO_EMPLOYEES.length,
    });
    expect(first.usersCreated).toBe(DEMO_EMPLOYEES.length);
    expect(await User.countDocuments()).toBe(userCount);
    expect(await AttendanceSession.countDocuments()).toBe(sessionCount);
    // The password was not reset by the second run.
    const user = await User.findOne({ employeeCode: 'DEMO-001' }).select('+passwordHash').orFail();
    expect(await verifyPassword('Demo-pass-2027', user.passwordHash)).toBe(true);
  });

  it('refuses to run in production', async () => {
    await expect(seedDemo(input, options({ nodeEnv: 'production' }))).rejects.toThrow(
      SeedDemoError,
    );
    expect(await User.countDocuments()).toBe(0);
  });

  it('refuses to touch a non-demo user that uses a demo employee code', async () => {
    const { user } = await createUser({
      employeeCode: 'DEMO-001',
      email: 'real.person@lesstaxi.test',
    });
    await expect(seedDemo(input, options())).rejects.toThrow(/non-demo user/);
    expect(await AttendanceSession.countDocuments({ employeeId: user._id })).toBe(0);
  });
});
