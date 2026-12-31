import { describe, expect, it } from 'vitest';
import { duplicateKeyIndexName, isDuplicateKeyError } from '../../../src/db/errors.js';

/** Mimics the shape of a MongoServerError for E11000 (real index errors are tested against MongoDB from T06). */
function duplicateKeyError(index: string): Error & { code: number; errmsg: string } {
  const errmsg = `E11000 duplicate key error collection: lesstaxi.users index: ${index} dup key: { email: "asha@lesstaxi.example" }`;
  return Object.assign(new Error(errmsg), { name: 'MongoServerError', code: 11000, errmsg });
}

describe('isDuplicateKeyError', () => {
  it('detects E11000 errors', () => {
    expect(isDuplicateKeyError(duplicateKeyError('uniq_email'))).toBe(true);
  });

  it('can match a specific index', () => {
    const err = duplicateKeyError('uniq_open_session_per_employee');
    expect(isDuplicateKeyError(err, 'uniq_open_session_per_employee')).toBe(true);
    expect(isDuplicateKeyError(err, 'uniq_email')).toBe(false);
  });

  it.each([null, undefined, 'E11000', new Error('E11000'), { code: 11001 }, { code: '11000' }])(
    'returns false for non-duplicate-key values (%j)',
    (value) => {
      expect(isDuplicateKeyError(value)).toBe(false);
    },
  );
});

describe('duplicateKeyIndexName', () => {
  it('reads the index name from errmsg', () => {
    expect(duplicateKeyIndexName(duplicateKeyError('uniq_employee_code'))).toBe(
      'uniq_employee_code',
    );
  });

  it('falls back to the Error message', () => {
    const err = new Error(
      'E11000 duplicate key error collection: x.y index: uniq_email dup key: { }',
    );
    expect(duplicateKeyIndexName(err)).toBe('uniq_email');
  });

  it('returns undefined when the message has no index', () => {
    expect(duplicateKeyIndexName({ code: 11000, errmsg: 'something else' })).toBeUndefined();
    expect(duplicateKeyIndexName(null)).toBeUndefined();
  });
});
