import type { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/password.js';
import { durationSeconds, toWorkDate } from '../../src/lib/time.js';
import {
  AttendanceSession,
  type AttendanceSessionDocument,
  type CloseReason,
} from '../../src/modules/attendance/attendance.model.js';
import {
  type Role,
  User,
  type UserAttrs,
  type UserDocument,
} from '../../src/modules/users/user.model.js';

/** Default password for factory users. Meets the password policy. */
export const DEFAULT_PASSWORD = 'Passw0rd-123';
/** Low cost keeps tests fast; production uses BCRYPT_COST (default 12). */
export const TEST_BCRYPT_COST = 4;

let sequence = 0;
let defaultHash: Promise<string> | undefined;

/** Hashing is the slow part, so the default password is hashed once per test file. */
function passwordHashFor(password: string): Promise<string> {
  if (password !== DEFAULT_PASSWORD) return hashPassword(password, TEST_BCRYPT_COST);
  defaultHash ??= hashPassword(DEFAULT_PASSWORD, TEST_BCRYPT_COST);
  return defaultHash;
}

export type UserOverrides = Partial<Omit<UserAttrs, 'passwordHash' | 'createdAt' | 'updatedAt'>> & {
  password?: string;
};

export interface CreatedUser {
  user: UserDocument;
  /** Plain-text password, for logging in as this user in tests. */
  password: string;
}

/**
 * Inserts a user directly through the model (bypassing the API) so tests can set up any state,
 * e.g. inactive users or historical data. Email and employee code are unique per call.
 */
export async function createUser(overrides: UserOverrides = {}): Promise<CreatedUser> {
  sequence += 1;
  const n = String(sequence).padStart(4, '0');
  const { password = DEFAULT_PASSWORD, ...fields } = overrides;

  const user = await User.create({
    employeeCode: `EMP-${n}`,
    email: `user${n}@lesstaxi.test`,
    fullName: `Test User ${n}`,
    role: 'EMPLOYEE' satisfies Role,
    ...fields,
    passwordHash: await passwordHashFor(password),
  });

  return { user, password };
}

export function createAdmin(overrides: UserOverrides = {}): Promise<CreatedUser> {
  return createUser({ role: 'ADMIN', ...overrides });
}

/** Matches APP_TIMEZONE's default and testConfig(), so factory work dates agree with the API's. */
export const TEST_TIMEZONE = 'Asia/Kolkata';

export interface SessionOverrides {
  employeeId: Types.ObjectId;
  status?: 'OPEN' | 'CLOSED';
  checkInAt?: Date;
  /** CLOSED only. Defaults to one hour after checkInAt. */
  checkOutAt?: Date;
  closeReason?: CloseReason;
  closedBy?: Types.ObjectId;
  timeZone?: string;
}

/**
 * Inserts a session directly through the model, so tests can create historical data that the API
 * itself never allows (past timestamps). workDate and durationSeconds are derived exactly as the
 * service does, so the model's consistency rules accept the document.
 */
export async function createSession(
  overrides: SessionOverrides,
): Promise<AttendanceSessionDocument> {
  const {
    employeeId,
    status = 'CLOSED',
    checkInAt = new Date(),
    timeZone = TEST_TIMEZONE,
  } = overrides;
  const workDate = toWorkDate(checkInAt, timeZone);

  if (status === 'OPEN') {
    return AttendanceSession.create({ employeeId, status, checkInAt, workDate });
  }

  const checkOutAt = overrides.checkOutAt ?? new Date(checkInAt.getTime() + 60 * 60 * 1000);
  return AttendanceSession.create({
    employeeId,
    status,
    checkInAt,
    workDate,
    checkOutAt,
    durationSeconds: durationSeconds(checkInAt, checkOutAt),
    closeReason: overrides.closeReason ?? 'EMPLOYEE',
    closedBy: overrides.closedBy ?? employeeId,
  });
}
