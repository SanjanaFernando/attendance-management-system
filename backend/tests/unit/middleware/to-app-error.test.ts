import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../../src/lib/errors.js';
import { toAppError } from '../../../src/middleware/error-handler.js';

function duplicateKeyError(index: string) {
  const errmsg = `E11000 duplicate key error collection: lesstaxi.users index: ${index} dup key: { email: "asha@lesstaxi.example" }`;
  return Object.assign(new Error(errmsg), { code: 11000, errmsg });
}

function bodyParserError(type: string, status: number) {
  return Object.assign(new Error('raw parser message'), { type, status, expose: true });
}

describe('toAppError', () => {
  it('returns AppError instances unchanged', () => {
    const err = new AppError('LAST_ADMIN');
    expect(toAppError(err)).toBe(err);
  });

  it('maps ZodError to VALIDATION_ERROR with path details', () => {
    const result = z.object({ email: z.email() }).safeParse({ email: 'bad' });
    const appError = toAppError(result.error);
    expect(appError.code).toBe('VALIDATION_ERROR');
    expect(appError.status).toBe(400);
    expect(appError.details).toEqual([{ path: 'email', message: expect.any(String) as string }]);
  });

  it.each([
    ['entity.parse.failed', 400, 'INVALID_JSON', 400],
    ['entity.too.large', 413, 'PAYLOAD_TOO_LARGE', 413],
    ['encoding.unsupported', 415, 'BAD_REQUEST', 400],
    ['request.aborted', 400, 'BAD_REQUEST', 400],
  ])('maps body-parser %s to %s', (type, status, code, expectedStatus) => {
    const appError = toAppError(bodyParserError(type, status));
    expect(appError.code).toBe(code);
    expect(appError.status).toBe(expectedStatus);
    expect(appError.message).not.toContain('raw parser message');
  });

  it.each([
    ['uniq_email', 'DUPLICATE_EMAIL'],
    ['uniq_employee_code', 'DUPLICATE_EMPLOYEE_CODE'],
    ['uniq_open_session_per_employee', 'ALREADY_CHECKED_IN'],
    ['some_other_unique_index', 'CONFLICT'],
  ])('maps E11000 on %s to %s', (index, code) => {
    const appError = toAppError(duplicateKeyError(index));
    expect(appError.code).toBe(code);
    expect(appError.status).toBe(409);
  });

  it('never exposes the duplicated value from the driver message', () => {
    const appError = toAppError(duplicateKeyError('uniq_email'));
    expect(JSON.stringify({ m: appError.message, d: appError.details })).not.toContain('asha@');
  });

  it('maps Mongoose CastError to VALIDATION_ERROR without echoing the value', () => {
    const castError = new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id');
    const appError = toAppError(castError);
    expect(appError.code).toBe('VALIDATION_ERROR');
    expect(appError.details).toEqual([{ path: '_id', message: 'Invalid value' }]);
    expect(JSON.stringify(appError.details)).not.toContain('not-an-id');
  });

  it('maps Mongoose ValidationError to VALIDATION_ERROR with field paths', async () => {
    const Probe = mongoose.model(
      'ValidationProbe',
      new mongoose.Schema({ name: { type: String, required: true } }),
    );
    const validationError: unknown = await new Probe({}).validate().catch((err: unknown) => err);
    expect(validationError).toBeInstanceOf(mongoose.Error.ValidationError);

    const appError = toAppError(validationError);
    expect(appError.code).toBe('VALIDATION_ERROR');
    expect(appError.details).toEqual([{ path: 'name', message: expect.any(String) as string }]);
  });

  it.each([
    new Error('database exploded'),
    new TypeError('x is undefined'),
    'a string',
    42,
    null,
    undefined,
  ])('maps unknown values to a generic INTERNAL_ERROR (%j)', (value) => {
    const appError = toAppError(value);
    expect(appError.code).toBe('INTERNAL_ERROR');
    expect(appError.status).toBe(500);
    expect(appError.message).toBe('An unexpected error occurred');
    expect(appError.details).toBeUndefined();
  });

  it('keeps the original error as the cause for logging', () => {
    const original = new Error('boom');
    expect(toAppError(original).cause).toBe(original);
  });
});
