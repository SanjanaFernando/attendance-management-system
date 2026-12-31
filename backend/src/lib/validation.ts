import { z } from 'zod';
import { BCRYPT_MAX_BYTES } from './password.js';

/** A 24-character hex MongoDB ObjectId. Validating it up front turns bad ids into 400s instead of CastErrors. */
export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id')
  .transform((s) => s.toLowerCase());

/** Route params containing a single `:id`. */
export const idParamsSchema = z.object({ id: objectIdSchema }).strict();

/** Strict empty body for state-transition endpoints (check-in, check-out, deactivate…). */
export const emptyBodySchema = z.object({}).strict();

const byteLength = (s: string): number => Buffer.byteLength(s, 'utf8');

/**
 * Policy for any password being set (create employee, reset, change, seed): 8–72 bytes,
 * at least one letter and one digit. Bytes, not characters, because bcrypt's limit is 72 bytes.
 * Not used for login, which accepts whatever was set before.
 */
export const passwordPolicySchema = z
  .string()
  .refine((s) => s.length >= 8, 'must be at least 8 characters')
  .refine((s) => byteLength(s) <= BCRYPT_MAX_BYTES, `must be at most ${BCRYPT_MAX_BYTES} bytes`)
  .refine((s) => /\p{L}/u.test(s), 'must contain at least one letter')
  .refine((s) => /\p{Nd}/u.test(s), 'must contain at least one digit');

/** Trimmed, lower-cased email (BR-02). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'must be at most 254 characters')
  .pipe(z.email('must be a valid email address'));

/** Trimmed, upper-cased employee code, e.g. LT-0042 (BR-02, A-03). */
export const employeeCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,20}$/, 'must be 3–20 characters: letters, digits or hyphens');

/** "YYYY-MM-DD" → Date at 00:00 UTC. Only call on a value that passed calendarDateSchema. */
export const calendarDateToUtc = (s: string): Date => new Date(`${s}T00:00:00.000Z`);

/**
 * A real calendar date as "YYYY-MM-DD" (stays a string). Rejects impossible dates such as 2026-02-30,
 * which JavaScript would otherwise roll over to March, and years outside 1900–2100.
 */
export const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date in YYYY-MM-DD format')
  .refine((s) => {
    const d = calendarDateToUtc(s);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'must be a real calendar date')
  .refine((s) => {
    const year = Number(s.slice(0, 4));
    return year >= 1900 && year <= 2100;
  }, 'must be between 1900 and 2100');

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'must be at least 2 characters')
  .max(100, 'must be at most 100 characters');
