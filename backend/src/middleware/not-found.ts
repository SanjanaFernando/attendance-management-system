import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

/** Catch-all for unmatched routes. The path is not echoed back to the client. */
export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 'Route not found'));
};
