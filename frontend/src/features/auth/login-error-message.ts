import { isApiError } from '@/lib/api-client';

/** Maps a login failure to a message for the user. Deliberately never reveals whether the email exists. */
export function loginErrorMessage(err: unknown): string {
  if (!isApiError(err)) return 'Something went wrong. Please try again.';

  switch (err.code) {
    case 'INVALID_CREDENTIALS':
      return 'Incorrect email or password.';
    case 'RATE_LIMITED': {
      const minutes = err.retryAfterSeconds ? Math.ceil(err.retryAfterSeconds / 60) : null;
      return minutes
        ? `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
        : 'Too many attempts. Please try again later.';
    }
    case 'VALIDATION_ERROR':
      return 'Please enter a valid email address and your password.';
    case 'NETWORK_ERROR':
      return 'Cannot reach the server. Check your connection and try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
