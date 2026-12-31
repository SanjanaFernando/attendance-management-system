import { z } from 'zod';

/** A 24-character hex MongoDB ObjectId. Validating it up front turns bad ids into 400s instead of CastErrors. */
export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id')
  .transform((s) => s.toLowerCase());

/** Route params containing a single `:id`. */
export const idParamsSchema = z.object({ id: objectIdSchema }).strict();

/** Strict empty body for state-transition endpoints (check-in, check-out, deactivate…). */
export const emptyBodySchema = z.object({}).strict();
