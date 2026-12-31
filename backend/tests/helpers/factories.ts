import { hashPassword } from '../../src/lib/password.js';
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
