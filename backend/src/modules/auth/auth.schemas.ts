import { z } from 'zod';
import { BCRYPT_MAX_BYTES } from '../../lib/password.js';
import { emailSchema, passwordPolicySchema } from '../../lib/validation.js';

/**
 * A password as typed by its owner, checked only against bcrypt's byte limit, so over-long inputs are
 * rejected rather than silently truncated. No complexity policy: an older password may predate it.
 */
const existingPasswordSchema = z
  .string()
  .min(1, 'is required')
  .refine(
    (s) => Buffer.byteLength(s, 'utf8') <= BCRYPT_MAX_BYTES,
    `must be at most ${BCRYPT_MAX_BYTES} bytes`,
  );

export const loginSchemas = {
  body: z.object({ email: emailSchema, password: existingPasswordSchema }).strict(),
};

/** API spec §3.4: the new password follows the policy and must differ from the current one. */
export const changePasswordSchemas = {
  body: z
    .object({ currentPassword: existingPasswordSchema, newPassword: passwordPolicySchema })
    .strict()
    .refine((body) => body.newPassword !== body.currentPassword, {
      path: ['newPassword'],
      message: 'must differ from the current password',
    }),
};

export type LoginInput = z.output<typeof loginSchemas.body>;
export type ChangePasswordInput = z.output<typeof changePasswordSchemas.body>;
