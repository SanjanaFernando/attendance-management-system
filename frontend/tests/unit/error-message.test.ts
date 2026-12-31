import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/error-message';
import type { ApiErrorCode } from '@/lib/types';

const err = (code: ApiErrorCode) => new ApiError({ status: 400, code, message: 'raw server text' });

describe('errorMessage', () => {
  it('has friendly defaults for common codes', () => {
    expect(errorMessage(err('NETWORK_ERROR'))).toContain('Cannot reach the server');
    expect(errorMessage(err('FORBIDDEN'))).toBe('You do not have permission to do this.');
  });

  it('lets a screen override specific codes', () => {
    expect(errorMessage(err('VALIDATION_ERROR'), { VALIDATION_ERROR: 'Check the dates.' })).toBe(
      'Check the dates.',
    );
  });

  it('never shows raw server text or unknown errors', () => {
    expect(errorMessage(err('INTERNAL_ERROR'))).toBe('Something went wrong. Please try again.');
    expect(errorMessage(new Error('stack trace'))).toBe('Something went wrong. Please try again.');
    expect(errorMessage(undefined)).toBe('Something went wrong. Please try again.');
  });
});
