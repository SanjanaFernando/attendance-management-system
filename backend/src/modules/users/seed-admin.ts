import { z } from 'zod';
import { isDuplicateKeyError } from '../../db/errors.js';
import { hashPassword } from '../../lib/password.js';
import {
  emailSchema,
  employeeCodeSchema,
  fullNameSchema,
  passwordPolicySchema,
} from '../../lib/validation.js';
import { User, USER_INDEX } from './user.model.js';

export const seedAdminInputSchema = z.object({
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: passwordPolicySchema,
  SEED_ADMIN_CODE: employeeCodeSchema,
  SEED_ADMIN_NAME: fullNameSchema,
});

export type SeedAdminInput = z.infer<typeof seedAdminInputSchema>;

export type SeedAdminResult =
  | { created: true; userId: string; email: string; employeeCode: string }
  | { created: false; reason: 'ACTIVE_ADMIN_EXISTS' };

export class SeedAdminError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SeedAdminError';
  }
}

/** Parses SEED_ADMIN_* variables. Error messages name the variable, never the value. */
export function parseSeedAdminInput(source: NodeJS.ProcessEnv): SeedAdminInput {
  const result = seedAdminInputSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new SeedAdminError(`Invalid seed configuration:\n  - ${issues.join('\n  - ')}`);
  }
  return result.data;
}

/**
 * Creates the first admin, but only if no ACTIVE admin exists (FR-AUTH-06). Idempotent.
 * If every admin has been deactivated, this is also the recovery path to regain access.
 */
export async function seedAdmin(
  input: SeedAdminInput,
  options: { bcryptCost: number },
): Promise<SeedAdminResult> {
  const activeAdminExists = await User.exists({ role: 'ADMIN', status: 'ACTIVE' });
  if (activeAdminExists) {
    return { created: false, reason: 'ACTIVE_ADMIN_EXISTS' };
  }

  const passwordHash = await hashPassword(input.SEED_ADMIN_PASSWORD, options.bcryptCost);

  try {
    const admin = await User.create({
      email: input.SEED_ADMIN_EMAIL,
      employeeCode: input.SEED_ADMIN_CODE,
      fullName: input.SEED_ADMIN_NAME,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });
    return {
      created: true,
      userId: admin._id.toString(),
      email: admin.email,
      employeeCode: admin.employeeCode,
    };
  } catch (err) {
    if (isDuplicateKeyError(err, USER_INDEX.email)) {
      throw new SeedAdminError(
        'SEED_ADMIN_EMAIL is already used by another user. Choose a different email, or reactivate that user instead.',
        { cause: err },
      );
    }
    if (isDuplicateKeyError(err, USER_INDEX.employeeCode)) {
      throw new SeedAdminError(
        'SEED_ADMIN_CODE is already used by another user. Choose a different employee code.',
        { cause: err },
      );
    }
    throw err;
  }
}
