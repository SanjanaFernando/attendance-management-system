import type { Request, RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { type Role, User } from '../modules/users/user.model.js';

export interface AuthContext {
  userId: string;
  /** Read from the database on every request, never trusted from the token. */
  role: Role;
}

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

export interface AuthenticateOptions {
  jwtSecret: string;
  /**
   * Let through a user who still has to replace an admin-set temporary password (FR-AUTH-07).
   * Only for the routes that user needs: reading their profile and changing the password.
   * Off by default, so every other route, including any added later, refuses them.
   */
  allowPendingPasswordChange?: boolean;
}

/**
 * Requires a valid access token and an ACTIVE user whose tokenVersion matches the token.
 * Loads the user on every request so deactivation, password changes and role changes take effect
 * immediately (ADR-004). Every such failure is the same 401 UNAUTHENTICATED.
 *
 * A user with mustChangePassword gets 403 PASSWORD_CHANGE_REQUIRED, unless the route opts in with
 * `allowPendingPasswordChange`.
 */
export function authenticate(options: AuthenticateOptions): RequestHandler {
  return async (req, _res, next) => {
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match?.[1]) {
      throw new AppError('UNAUTHENTICATED');
    }

    const claims = verifyAccessToken(match[1], options.jwtSecret);

    const user = await User.findById(claims.sub)
      .select('status role tokenVersion mustChangePassword')
      .lean();
    if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.tv) {
      throw new AppError('UNAUTHENTICATED');
    }
    // `=== true`: documents created before the field existed have no value and are not affected.
    if (user.mustChangePassword === true && !options.allowPendingPasswordChange) {
      throw new AppError('PASSWORD_CHANGE_REQUIRED');
    }

    req.auth = { userId: claims.sub, role: user.role };
    next();
  };
}

/** The authenticated user. Throws (as a 500) if used on a route without `authenticate`. */
export function requireAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new Error('requireAuth() called on a route without authenticate() middleware');
  }
  return req.auth;
}
