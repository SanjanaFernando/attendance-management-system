import type { Types } from 'mongoose';
import { z } from 'zod';
import { isDuplicateKeyError } from '../../db/errors.js';
import { hashPassword } from '../../lib/password.js';
import {
  addDays,
  dayOfWeek,
  durationSeconds,
  toWorkDate,
  zonedTimeToInstant,
} from '../../lib/time.js';
import { passwordPolicySchema } from '../../lib/validation.js';
import { AttendanceSession, type AttendanceSessionAttrs } from '../attendance/attendance.model.js';
import { User, USER_INDEX } from '../users/user.model.js';

/** Every demo user's email ends with this. Used to tell demo users apart from real ones. */
export const DEMO_EMAIL_DOMAIN = 'demo.lesstaxi.example';
/** Weekday history is generated for this many calendar days before today. */
export const DEMO_HISTORY_DAYS = 14;

type TodayPlan =
  | { kind: 'none' }
  /** Checked in `hoursAgo` hours before the seed ran and still working. */
  | { kind: 'open'; hoursAgo: number }
  /** Worked earlier today and already checked out. */
  | { kind: 'closed'; hoursAgo: number; hoursWorked: number }
  /** Checked in long ago and never checked out, so the report flags it (MAX_SESSION_HOURS). */
  | { kind: 'stale'; hoursAgo: number };

interface DemoEmployee {
  code: string;
  localPart: string;
  fullName: string;
  department: string;
  designation: string;
  today: TodayPlan;
  /** Deactivated this many days ago. History before that is kept (BR-10). */
  deactivatedDaysAgo?: number;
}

export const DEMO_EMPLOYEES: readonly DemoEmployee[] = [
  {
    code: 'DEMO-001',
    localPart: 'aarav.sharma',
    fullName: 'Aarav Sharma',
    department: 'Operations',
    designation: 'Dispatcher',
    today: { kind: 'open', hoursAgo: 2 },
  },
  {
    code: 'DEMO-002',
    localPart: 'priya.nair',
    fullName: 'Priya Nair',
    department: 'Operations',
    designation: 'Fleet Coordinator',
    today: { kind: 'open', hoursAgo: 0.75 },
  },
  {
    code: 'DEMO-003',
    localPart: 'rohan.mehta',
    fullName: 'Rohan Mehta',
    department: 'Customer Support',
    designation: 'Support Agent',
    today: { kind: 'closed', hoursAgo: 5, hoursWorked: 4 },
  },
  {
    code: 'DEMO-004',
    localPart: 'kavya.iyer',
    fullName: 'Kavya Iyer',
    department: 'Customer Support',
    designation: 'Team Lead',
    today: { kind: 'stale', hoursAgo: 20 },
  },
  {
    code: 'DEMO-005',
    localPart: 'arjun.reddy',
    fullName: 'Arjun Reddy',
    department: 'Finance',
    designation: 'Accountant',
    today: { kind: 'none' },
  },
  {
    code: 'DEMO-006',
    localPart: 'sneha.patel',
    fullName: 'Sneha Patel',
    department: 'Engineering',
    designation: 'Software Engineer',
    today: { kind: 'open', hoursAgo: 3.5 },
  },
  {
    code: 'DEMO-007',
    localPart: 'vikram.singh',
    fullName: 'Vikram Singh',
    department: 'Engineering',
    designation: 'QA Engineer',
    today: { kind: 'none' },
    deactivatedDaysAgo: 3,
  },
  {
    code: 'DEMO-008',
    localPart: 'ananya.das',
    fullName: 'Ananya Das',
    department: 'Human Resources',
    designation: 'HR Executive',
    today: { kind: 'none' },
  },
];

export const seedDemoInputSchema = z.object({ SEED_DEMO_PASSWORD: passwordPolicySchema });
export type SeedDemoInput = z.infer<typeof seedDemoInputSchema>;

export interface SeedDemoOptions {
  bcryptCost: number;
  timeZone: string;
  nodeEnv: 'development' | 'test' | 'production';
  /** Server time the demo data is built around. */
  now: Date;
}

export interface SeedDemoResult {
  usersCreated: number;
  usersExisting: number;
  sessionsCreated: number;
  /** Demo users that already had sessions, so none were added for them. */
  usersWithExistingSessions: number;
}

export class SeedDemoError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SeedDemoError';
  }
}

/** Parses SEED_DEMO_PASSWORD. Error messages name the variable, never the value. */
export function parseSeedDemoInput(source: NodeJS.ProcessEnv): SeedDemoInput {
  const result = seedDemoInputSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new SeedDemoError(`Invalid demo seed configuration:\n  - ${issues.join('\n  - ')}`);
  }
  return result.data;
}

export const demoEmail = (e: DemoEmployee): string => `${e.localPart}@${DEMO_EMAIL_DOMAIN}`;

/** Small deterministic PRNG (mulberry32), so the same employee and day always get the same times. */
function randomFor(key: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type NewSession = Omit<AttendanceSessionAttrs, 'createdAt' | 'updatedAt'>;

function closedSession(
  employeeId: Types.ObjectId,
  checkInAt: Date,
  checkOutAt: Date,
  timeZone: string,
): NewSession {
  return {
    employeeId,
    workDate: toWorkDate(checkInAt, timeZone),
    checkInAt,
    checkOutAt,
    status: 'CLOSED',
    durationSeconds: durationSeconds(checkInAt, checkOutAt),
    closeReason: 'EMPLOYEE',
    closedBy: employeeId,
  };
}

function openSession(employeeId: Types.ObjectId, checkInAt: Date, timeZone: string): NewSession {
  return {
    employeeId,
    workDate: toWorkDate(checkInAt, timeZone),
    checkInAt,
    checkOutAt: null,
    status: 'OPEN',
    durationSeconds: null,
    closeReason: null,
    closedBy: null,
  };
}

const hoursBefore = (now: Date, hours: number): Date =>
  new Date(now.getTime() - Math.round(hours * 3_600_000));

/**
 * Past weekdays: usually a morning and an afternoon session (multiple sessions per day, BR-05),
 * sometimes one long session, occasionally absent. Times vary by a few minutes per employee and day.
 */
function historySessions(
  employee: DemoEmployee,
  employeeId: Types.ObjectId,
  today: string,
  timeZone: string,
): NewSession[] {
  const sessions: NewSession[] = [];
  const at = (date: string, minutesAfterMidnight: number): Date =>
    zonedTimeToInstant(
      date,
      Math.floor(minutesAfterMidnight / 60),
      minutesAfterMidnight % 60,
      timeZone,
    );

  for (let daysAgo = DEMO_HISTORY_DAYS; daysAgo >= 1; daysAgo--) {
    if (employee.deactivatedDaysAgo !== undefined && daysAgo <= employee.deactivatedDaysAgo)
      continue;
    const date = addDays(today, -daysAgo);
    const weekday = dayOfWeek(date);
    if (weekday === 0 || weekday === 6) continue;

    const rand = randomFor(`${employee.code}|${date}`);
    const jitter = (spread: number): number => Math.round((rand() * 2 - 1) * spread);
    const roll = rand();
    if (roll < 0.08) continue; // absent

    if (roll < 0.3) {
      sessions.push(
        closedSession(
          employeeId,
          at(date, 9 * 60 + jitter(30)),
          at(date, 17 * 60 + 30 + jitter(30)),
          timeZone,
        ),
      );
    } else {
      sessions.push(
        closedSession(
          employeeId,
          at(date, 9 * 60 + jitter(20)),
          at(date, 13 * 60 + jitter(10)),
          timeZone,
        ),
      );
      sessions.push(
        closedSession(
          employeeId,
          at(date, 13 * 60 + 45 + jitter(15)),
          at(date, 18 * 60 + jitter(30)),
          timeZone,
        ),
      );
    }
  }
  return sessions;
}

function todaySessions(
  plan: TodayPlan,
  employeeId: Types.ObjectId,
  now: Date,
  timeZone: string,
): NewSession[] {
  switch (plan.kind) {
    case 'none':
      return [];
    case 'open':
    case 'stale':
      return [openSession(employeeId, hoursBefore(now, plan.hoursAgo), timeZone)];
    case 'closed':
      return [
        closedSession(
          employeeId,
          hoursBefore(now, plan.hoursAgo),
          hoursBefore(now, plan.hoursAgo - plan.hoursWorked),
          timeZone,
        ),
      ];
  }
}

/** All demo sessions for one employee, with none overlapping and none in the future. */
export function buildDemoSessions(
  employee: DemoEmployee,
  employeeId: Types.ObjectId,
  now: Date,
  timeZone: string,
): NewSession[] {
  const today = toWorkDate(now, timeZone);
  const recent = todaySessions(employee.today, employeeId, now, timeZone);
  const firstRecent = recent[0]?.checkInAt.getTime() ?? now.getTime();
  // A recent session (e.g. the 20-hour stale one) can start on a previous day; drop any history it would overlap.
  const history = historySessions(employee, employeeId, today, timeZone).filter(
    (s) => s.checkOutAt !== null && s.checkOutAt.getTime() < firstRecent,
  );
  return [...history, ...recent];
}

/**
 * Adds sample employees and attendance sessions for demos and manual testing (T27). Idempotent:
 * - a demo user that already exists (same employee code) is left untouched, password included
 * - sessions are added only for demo users that have none yet, so re-running never duplicates them
 * Refuses to run in production, and refuses to touch a non-demo user that happens to use a demo code.
 */
export async function seedDemo(
  input: SeedDemoInput,
  options: SeedDemoOptions,
): Promise<SeedDemoResult> {
  if (options.nodeEnv === 'production') {
    throw new SeedDemoError('Refusing to add demo data while NODE_ENV=production.');
  }

  const result: SeedDemoResult = {
    usersCreated: 0,
    usersExisting: 0,
    sessionsCreated: 0,
    usersWithExistingSessions: 0,
  };
  const passwordHash = await hashPassword(input.SEED_DEMO_PASSWORD, options.bcryptCost);
  const admin = await User.findOne({ role: 'ADMIN', status: 'ACTIVE' }).select('_id').lean();

  for (const employee of DEMO_EMPLOYEES) {
    const existing = await User.findOne({ employeeCode: employee.code }).select('_id email').lean();
    let employeeId: Types.ObjectId;

    if (existing && existing.email !== demoEmail(employee)) {
      throw new SeedDemoError(
        `Employee code ${employee.code} belongs to a non-demo user. Nothing was changed for it; remove or rename that user first.`,
      );
    }

    if (existing) {
      employeeId = existing._id;
      result.usersExisting += 1;
    } else {
      const deactivatedAt =
        employee.deactivatedDaysAgo === undefined
          ? null
          : zonedTimeToInstant(
              addDays(toWorkDate(options.now, options.timeZone), -employee.deactivatedDaysAgo),
              19,
              0,
              options.timeZone,
            );
      try {
        const created = await User.create({
          employeeCode: employee.code,
          email: demoEmail(employee),
          fullName: employee.fullName,
          department: employee.department,
          designation: employee.designation,
          joinedOn: new Date(
            `${addDays(toWorkDate(options.now, options.timeZone), -180)}T00:00:00.000Z`,
          ),
          passwordHash,
          role: 'EMPLOYEE',
          status: deactivatedAt ? 'INACTIVE' : 'ACTIVE',
          deactivatedAt,
          deactivatedBy: deactivatedAt ? (admin?._id ?? null) : null,
          // Matches what real deactivation does: existing tokens stop working (ADR-004).
          tokenVersion: deactivatedAt ? 1 : 0,
        });
        employeeId = created._id;
        result.usersCreated += 1;
      } catch (err) {
        if (isDuplicateKeyError(err, USER_INDEX.email)) {
          throw new SeedDemoError(`Email ${demoEmail(employee)} is already used by another user.`, {
            cause: err,
          });
        }
        throw err;
      }
    }

    if (await AttendanceSession.exists({ employeeId })) {
      result.usersWithExistingSessions += 1;
      continue;
    }
    const sessions = buildDemoSessions(employee, employeeId, options.now, options.timeZone);
    if (sessions.length > 0) {
      await AttendanceSession.insertMany(sessions);
      result.sessionsCreated += sessions.length;
    }
  }

  return result;
}
