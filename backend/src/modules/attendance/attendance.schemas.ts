import { z } from 'zod';
import { paginationQueryShape } from '../../lib/pagination.js';
import { calendarDateSchema, emptyBodySchema, objectIdSchema } from '../../lib/validation.js';
import { SESSION_STATUSES } from './attendance.model.js';

/**
 * Check-in and check-out take no input at all: the user comes from the token and the time from the
 * server clock. Strict empty bodies turn any client-supplied timestamp or employeeId into a 400 (BR-07, EC-05).
 */
export const checkInSchemas = { body: emptyBodySchema };
export const checkOutSchemas = { body: emptyBodySchema };
export const currentAttendanceSchemas = { query: z.object({}).strict() };

/** Work-date range + status + pagination, shared by the self and admin lists. */
const historyQueryShape = {
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  status: z.enum(SESSION_STATUSES).optional(),
  ...paginationQueryShape,
};

/** Own history. There is deliberately no employeeId: the user is always the token's subject (T1). */
export const myHistorySchemas = { query: z.object(historyQueryShape).strict() };

/** Admin list across employees. */
export const listSessionsSchemas = {
  query: z.object({ ...historyQueryShape, employeeId: objectIdSchema.optional() }).strict(),
};

/** Admin force-close (FR-ATT-07): no body, the close time comes from the server clock. */
export const forceCloseSchemas = {
  params: z.object({ sessionId: objectIdSchema }).strict(),
  body: emptyBodySchema,
};

export type MyHistoryQuery = z.output<typeof myHistorySchemas.query>;
export type ListSessionsQuery = z.output<typeof listSessionsSchemas.query>;
