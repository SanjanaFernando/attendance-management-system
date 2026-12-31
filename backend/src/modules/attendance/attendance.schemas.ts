import { z } from 'zod';
import { emptyBodySchema } from '../../lib/validation.js';

/**
 * Check-in and check-out take no input at all: the user comes from the token and the time from the
 * server clock. Strict empty bodies turn any client-supplied timestamp or employeeId into a 400 (BR-07, EC-05).
 */
export const checkInSchemas = { body: emptyBodySchema };
export const checkOutSchemas = { body: emptyBodySchema };
export const currentAttendanceSchemas = { query: z.object({}).strict() };
