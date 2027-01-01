import type { ZodError } from 'zod';

/**
 * Error catalogue: every API error code with its HTTP status and default message.
 * This is the single source of truth for docs/04-api-specification.md §2.4.
 */
export const ERROR_CATALOGUE = {
  VALIDATION_ERROR: { status: 400, message: 'Request validation failed' },
  INVALID_JSON: { status: 400, message: 'Request body is not valid JSON' },
  BAD_REQUEST: { status: 400, message: 'Bad request' },
  UNAUTHENTICATED: { status: 401, message: 'Authentication required' },
  INVALID_CREDENTIALS: { status: 401, message: 'Invalid email or password' },
  INVALID_CURRENT_PASSWORD: { status: 401, message: 'Current password is incorrect' },
  FORBIDDEN: { status: 403, message: 'You do not have permission to perform this action' },
  PASSWORD_CHANGE_REQUIRED: {
    status: 403,
    message: 'You must change your temporary password before continuing',
  },
  NOT_FOUND: { status: 404, message: 'Resource not found' },
  CONFLICT: { status: 409, message: 'The request conflicts with existing data' },
  DUPLICATE_EMAIL: { status: 409, message: 'Email is already in use' },
  DUPLICATE_EMPLOYEE_CODE: { status: 409, message: 'Employee code is already in use' },
  ALREADY_CHECKED_IN: { status: 409, message: 'You already have an open attendance session' },
  NO_OPEN_SESSION: { status: 409, message: 'There is no open attendance session' },
  ALREADY_INACTIVE: { status: 409, message: 'Employee is already inactive' },
  ALREADY_ACTIVE: { status: 409, message: 'Employee is already active' },
  CANNOT_MODIFY_SELF: {
    status: 409,
    message: 'You cannot perform this action on your own account',
  },
  LAST_ADMIN: { status: 409, message: 'At least one active admin must remain' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'Request body is too large' },
  RATE_LIMITED: { status: 429, message: 'Too many requests, please try again later' },
  INTERNAL_ERROR: { status: 500, message: 'An unexpected error occurred' },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERROR_CATALOGUE;

/**
 * The only error type services should throw for expected failures.
 * The HTTP status always comes from the catalogue, so a code can never be paired with the wrong status.
 * `details` is sent to the client: never put secrets, hashes or other users' data in it.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ErrorCode, message?: string, details?: unknown, options?: { cause?: unknown }) {
    super(message ?? ERROR_CATALOGUE[code].message, options);
    this.name = 'AppError';
    this.code = code;
    this.status = ERROR_CATALOGUE[code].status;
    this.details = details;
  }
}

/** Shape of an entry in `error.details` for validation failures. */
export interface ValidationIssue {
  path: string;
  message: string;
}

/** Converts Zod issues into `{ path, message }` details, optionally prefixed (e.g. `body.email`). */
export function zodIssuesToDetails(error: ZodError, prefix?: string): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter((p) => p !== undefined && p !== '').join('.'),
    message: issue.message,
  }));
}
