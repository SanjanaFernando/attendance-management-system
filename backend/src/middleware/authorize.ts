import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import type { Role } from '../modules/users/user.model.js';

/**
 * Allows only the given roles. Must run after `authenticate`.
 * Mount it at router level for admin routers, so no individual route can forget it (security design §1).
 */
export function authorize(...allowed: readonly Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new AppError('UNAUTHENTICATED'));
      return;
    }
    if (!allowed.includes(req.auth.role)) {
      next(new AppError('FORBIDDEN'));
      return;
    }
    next();
  };
}
