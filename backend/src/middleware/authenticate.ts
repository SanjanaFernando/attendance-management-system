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

/**
 * Requires a valid access token and an ACTIVE user whose tokenVersion matches the token.
 * Loads the user on every request so deactivation, password changes and role changes take effect
 * immediately (ADR-004). Every failure is the same 401 UNAUTHENTICATED.
 */
export function authenticate(options: { jwtSecret: string }): RequestHandler {
  return async (req, _res, next) => {
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match?.[1]) {
      throw new AppError('UNAUTHENTICATED');
    }

    const claims = verifyAccessToken(match[1], options.jwtSecret);

    const user = await User.findById(claims.sub).select('status role tokenVersion').lean();
    if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.tv) {
      throw new AppError('UNAUTHENTICATED');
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
