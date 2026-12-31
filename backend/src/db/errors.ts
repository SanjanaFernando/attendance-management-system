import type { ErrorCode } from '../lib/errors.js';

/**
 * Unique index name → API error code. Index names are part of the code contract
 * (docs/03-database-design.md §4): renaming an index requires updating this map.
 */
export const DUPLICATE_KEY_ERROR_CODES: Readonly<Record<string, ErrorCode>> = {
  uniq_email: 'DUPLICATE_EMAIL',
  uniq_employee_code: 'DUPLICATE_EMPLOYEE_CODE',
  uniq_open_session_per_employee: 'ALREADY_CHECKED_IN',
};

const MONGO_DUPLICATE_KEY = 11000;
const INDEX_NAME_PATTERN = /index: (\S+) dup key/;

/** True for a MongoDB duplicate-key error (E11000), optionally on a specific index. */
export function isDuplicateKeyError(err: unknown, indexName?: string): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  if (err.code !== MONGO_DUPLICATE_KEY) return false;
  return indexName === undefined || duplicateKeyIndexName(err) === indexName;
}

/** Extracts the index name from an E11000 error message, e.g. "... index: uniq_email dup key: {...}". */
export function duplicateKeyIndexName(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const message =
    'errmsg' in err && typeof err.errmsg === 'string'
      ? err.errmsg
      : err instanceof Error
        ? err.message
        : '';
  return INDEX_NAME_PATTERN.exec(message)?.[1];
}
