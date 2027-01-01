import { z } from 'zod';
import { paginationQueryShape } from '../../lib/pagination.js';
import {
  calendarDateSchema,
  calendarDateToUtc,
  emailSchema,
  emptyBodySchema,
  employeeCodeSchema,
  fullNameSchema,
  idParamsSchema,
  passwordPolicySchema,
} from '../../lib/validation.js';
import { ROLES, USER_STATUSES } from './user.model.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'must not be empty (send null to clear it)')
    .max(max, `must be at most ${max} characters`);

const phoneSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty (send null to clear it)')
  .max(20, 'must be at most 20 characters')
  .regex(/^[0-9+\-() ]+$/, 'may contain only digits, spaces and + - ( )');

/** joinedOn: a calendar date stored as 00:00 UTC (docs/03-database-design.md §2). */
const joinedOnSchema = calendarDateSchema.transform(calendarDateToUtc);

export const listEmployeesSchemas = {
  query: z
    .object({
      search: z.string().trim().min(1).max(100).optional(),
      status: z.enum(USER_STATUSES).optional(),
      role: z.enum(ROLES).optional(),
      department: z.string().trim().min(1).max(100).optional(),
      sort: z
        .enum(['employeeCode', '-employeeCode', 'fullName', '-fullName', 'createdAt', '-createdAt'])
        .default('employeeCode'),
      ...paginationQueryShape,
    })
    .strict(),
};

export const createEmployeeSchemas = {
  body: z
    .object({
      employeeCode: employeeCodeSchema,
      fullName: fullNameSchema,
      email: emailSchema,
      password: passwordPolicySchema,
      role: z.enum(ROLES).default('EMPLOYEE'),
      department: optionalText(100).optional(),
      designation: optionalText(100).optional(),
      phone: phoneSchema.optional(),
      joinedOn: joinedOnSchema.optional(),
    })
    .strict(),
};

export const getEmployeeSchemas = { params: idParamsSchema };

/** No input besides the id: the time comes from the server and the actor from the token. */
export const deactivateEmployeeSchemas = { params: idParamsSchema, body: emptyBodySchema };
export const reactivateEmployeeSchemas = { params: idParamsSchema, body: emptyBodySchema };

/** Admin sets a temporary password (FR-EMP-08). Same policy as any password being set. */
export const resetPasswordSchemas = {
  params: idParamsSchema,
  body: z.object({ newPassword: passwordPolicySchema }).strict(),
};

/**
 * Partial update. employeeCode (immutable), password, status and tokenVersion are deliberately absent:
 * strict() turns any attempt to send them into a 400 (mass assignment protection).
 */
export const updateEmployeeSchemas = {
  params: idParamsSchema,
  body: z
    .object({
      fullName: fullNameSchema.optional(),
      email: emailSchema.optional(),
      role: z.enum(ROLES).optional(),
      department: optionalText(100).nullable().optional(),
      designation: optionalText(100).nullable().optional(),
      phone: phoneSchema.nullable().optional(),
      joinedOn: joinedOnSchema.nullable().optional(),
    })
    .strict()
    .refine((body) => Object.keys(body).length > 0, 'must contain at least one field to update'),
};

export type ListEmployeesQuery = z.output<typeof listEmployeesSchemas.query>;
export type CreateEmployeeInput = z.output<typeof createEmployeeSchemas.body>;
export type UpdateEmployeeInput = z.output<typeof updateEmployeeSchemas.body>;
