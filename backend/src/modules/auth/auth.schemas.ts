import { z } from 'zod';
import { BCRYPT_MAX_BYTES } from '../../lib/password.js';
import { emailSchema } from '../../lib/validation.js';

/**
 * Login does not apply the password policy (an older password may predate it),
 * only bcrypt's byte limit, so over-long inputs are rejected rather than silently truncated.
 */
export const loginSchemas = {
  body: z
    .object({
      email: emailSchema,
      password: z
        .string()
        .min(1, 'is required')
        .refine(
          (s) => Buffer.byteLength(s, 'utf8') <= BCRYPT_MAX_BYTES,
          `must be at most ${BCRYPT_MAX_BYTES} bytes`,
        ),
    })
    .strict(),
};

export type LoginInput = z.output<typeof loginSchemas.body>;
