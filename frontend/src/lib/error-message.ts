import { isApiError } from './api-client';
import type { ApiErrorCode } from './types';

const DEFAULTS: Partial<Record<ApiErrorCode, string>> = {
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
  FORBIDDEN: 'You do not have permission to do this.',
  PASSWORD_CHANGE_REQUIRED: 'Change your temporary password to continue.',
  NOT_FOUND: 'That item no longer exists.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  VALIDATION_ERROR: 'Some of the values are not valid.',
};

const FALLBACK = 'Something went wrong. Please try again.';

/**
 * A user-facing message for any failure. Pass overrides for codes a screen expects (e.g. conflicts).
 * Raw server messages are not shown for 5xx or unknown errors.
 */
export function errorMessage(
  err: unknown,
  overrides: Partial<Record<ApiErrorCode, string>> = {},
): string {
  if (!isApiError(err)) return FALLBACK;
  return overrides[err.code] ?? DEFAULTS[err.code] ?? FALLBACK;
}
