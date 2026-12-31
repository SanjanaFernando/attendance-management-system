import { z } from 'zod';
import { paginationQueryShape } from '../../lib/pagination.js';
import { calendarDateSchema, objectIdSchema } from '../../lib/validation.js';

/** from and to are required here (API spec §3.18); span and order are checked by resolveDateRange. */
export const attendanceSummarySchemas = {
  query: z
    .object({
      from: calendarDateSchema,
      to: calendarDateSchema,
      employeeId: objectIdSchema.optional(),
      department: z.string().trim().min(1).max(100).optional(),
      ...paginationQueryShape,
    })
    .strict(),
};

export type AttendanceSummaryQuery = z.output<typeof attendanceSummarySchemas.query>;
