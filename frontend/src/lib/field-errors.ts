import { isApiError } from './api-client';
import type { ValidationIssue } from './types';

/** Maps conflict codes to the form field they concern. */
const CONFLICT_FIELDS: Record<string, { field: string; message: string }> = {
  DUPLICATE_EMAIL: { field: 'email', message: 'This email is already used by another employee.' },
  DUPLICATE_EMPLOYEE_CODE: {
    field: 'employeeCode',
    message: 'This employee code is already in use.',
  },
};

/**
 * Turns an API error into per-field messages for a form:
 * - VALIDATION_ERROR details (`body.email`) become `{ email: '...' }`
 * - duplicate email / employee code conflicts are attached to their field
 * Anything else returns an empty object (show it as a general error instead).
 */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!isApiError(err)) return {};

  const conflict = CONFLICT_FIELDS[err.code];
  if (conflict) return { [conflict.field]: conflict.message };

  if (err.code !== 'VALIDATION_ERROR' || !Array.isArray(err.details)) return {};
  const result: Record<string, string> = {};
  for (const issue of err.details as ValidationIssue[]) {
    const field = issue.path.replace(/^body\.?/, '');
    if (field && !(field in result)) result[field] = sentence(issue.message);
  }
  return result;
}

/** "must be at least 8 characters" → "Must be at least 8 characters." */
function sentence(message: string): string {
  const text = message.charAt(0).toUpperCase() + message.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
