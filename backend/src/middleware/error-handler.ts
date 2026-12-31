import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import {
  DUPLICATE_KEY_ERROR_CODES,
  duplicateKeyIndexName,
  isDuplicateKeyError,
} from '../db/errors.js';
import { AppError, zodIssuesToDetails } from '../lib/errors.js';
import { logger, serializeError } from '../lib/logger.js';
import { requestPath } from './request-context.js';

/** Error thrown by express.json() (body-parser). */
interface BodyParserError {
  type: string;
  status: number;
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    typeof err.type === 'string' &&
    'status' in err &&
    typeof err.status === 'number'
  );
}

/**
 * Translates any thrown value into an AppError. Pure, so it can be unit-tested.
 * Never copies raw driver messages to the client: they can contain user data (e.g. the duplicate email).
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new AppError('VALIDATION_ERROR', undefined, zodIssuesToDetails(err), { cause: err });
  }

  if (isBodyParserError(err)) {
    if (err.type === 'entity.parse.failed')
      return new AppError('INVALID_JSON', undefined, undefined, { cause: err });
    if (err.type === 'entity.too.large')
      return new AppError('PAYLOAD_TOO_LARGE', undefined, undefined, { cause: err });
    if (err.status >= 400 && err.status < 500)
      return new AppError('BAD_REQUEST', undefined, undefined, { cause: err });
  }

  if (isDuplicateKeyError(err)) {
    const index = duplicateKeyIndexName(err);
    const code = (index && DUPLICATE_KEY_ERROR_CODES[index]) || 'CONFLICT';
    return new AppError(code, undefined, undefined, { cause: err });
  }

  // Inputs are validated with Zod before reaching Mongoose, so these indicate a gap in a schema.
  // They are still client errors, not server faults.
  if (err instanceof mongoose.Error.CastError) {
    return new AppError(
      'VALIDATION_ERROR',
      undefined,
      [{ path: err.path, message: 'Invalid value' }],
      {
        cause: err,
      },
    );
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return new AppError('VALIDATION_ERROR', undefined, details, { cause: err });
  }

  return new AppError('INTERNAL_ERROR', undefined, undefined, { cause: err });
}

/**
 * Central error handler: the only place that turns errors into HTTP responses.
 * 5xx responses always carry the generic message; the real error is logged with the request id.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  const appError = toAppError(err);

  if (appError.status >= 500) {
    logger.error('http.unhandled_error', {
      requestId: req.requestId,
      method: req.method,
      path: requestPath(req.originalUrl),
      ...serializeError(err),
    });
  }

  // Too late to send a JSON error; let Express close the connection.
  if (res.headersSent) {
    next(err);
    return;
  }

  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details === undefined ? {} : { details: appError.details }),
      requestId: req.requestId,
    },
  });
};
