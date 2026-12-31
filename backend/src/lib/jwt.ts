import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { ROLES, type Role } from '../modules/users/user.model.js';
import { AppError } from './errors.js';
import { objectIdSchema } from './validation.js';

/** The only accepted algorithm. Passing it explicitly to verify() rules out `alg: none` and algorithm confusion. */
const ALGORITHM = 'HS256';

export interface AccessTokenClaims {
  /** User id. */
  sub: string;
  /** Role at issue time. Informational only: authorization always uses the role from the database. */
  role: Role;
  /** tokenVersion at issue time. A mismatch with the database revokes the token. */
  tv: number;
}

const claimsSchema = z.object({
  sub: objectIdSchema,
  role: z.enum(ROLES),
  tv: z.number().int().min(0),
});

const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400 } as const;

/** Converts the validated JWT_EXPIRES_IN format (e.g. "30m", "8h", "1d") to seconds. */
export function durationToSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) throw new Error(`Invalid duration: ${value}`);
  return Number(match[1]) * UNIT_SECONDS[match[2] as keyof typeof UNIT_SECONDS];
}

export function signAccessToken(
  claims: AccessTokenClaims,
  options: { secret: string; expiresInSeconds: number },
): string {
  return jwt.sign({ role: claims.role, tv: claims.tv }, options.secret, {
    algorithm: ALGORITHM,
    subject: claims.sub,
    expiresIn: options.expiresInSeconds,
  });
}

/**
 * Verifies signature, algorithm and expiry, then validates the claim shapes.
 * Any failure becomes UNAUTHENTICATED: clients never learn why a token was rejected.
 */
export function verifyAccessToken(token: string, secret: string): AccessTokenClaims {
  let payload: unknown;
  try {
    payload = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  } catch (err) {
    throw new AppError('UNAUTHENTICATED', undefined, undefined, { cause: err });
  }

  const parsed = claimsSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('UNAUTHENTICATED', undefined, undefined, { cause: parsed.error });
  }
  return parsed.data;
}
