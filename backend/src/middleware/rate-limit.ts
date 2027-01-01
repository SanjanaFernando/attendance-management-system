import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit, type RateLimitExceededEventHandler } from 'express-rate-limit';
import { AppError } from '../lib/errors.js';

export interface LoginRateLimitOptions {
  /** Failed attempts allowed per IP + email per window. */
  maxPerEmail: number;
  windowMinutes: number;
}

/** How much more generous the per-IP limit is than the per-IP+email limit. */
export const PER_IP_MULTIPLIER = 10;

/** Respond with the standard error envelope. The library has already set `Retry-After`. */
const rejectWithAppError: RateLimitExceededEventHandler = (_req, _res, next) => {
  next(new AppError('RATE_LIMITED'));
};

const clientIp = (req: Request): string => ipKeyGenerator(req.ip ?? 'unknown');

const normalisedEmail = (req: Request): string => {
  const body: unknown = req.body;
  const email =
    typeof body === 'object' && body !== null && 'email' in body && typeof body.email === 'string'
      ? body.email.trim().toLowerCase()
      : '';
  return email.slice(0, 254);
};

/**
 * Brute-force protection for login (FR-AUTH-05), as two limiters:
 * 1. per IP + email: `maxPerEmail` FAILED attempts per window. Successful logins don't count, so a user
 *    who gets the password right is never locked out by their own logins.
 * 2. per IP: `maxPerEmail × 10` attempts per window, against spraying many emails from one address.
 *
 * Stores are in memory, so limits are per process (accepted: single instance, security design §5).
 * Runs before validation so malformed requests are limited too.
 */
export function loginRateLimit(options: LoginRateLimitOptions): RequestHandler[] {
  const windowMs = options.windowMinutes * 60_000;
  const common = {
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rejectWithAppError,
  } as const;

  return [
    rateLimit({
      ...common,
      identifier: 'login-ip',
      limit: options.maxPerEmail * PER_IP_MULTIPLIER,
      keyGenerator: clientIp,
    }),
    rateLimit({
      ...common,
      identifier: 'login-ip-email',
      limit: options.maxPerEmail,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => `${clientIp(req)}|${normalisedEmail(req)}`,
    }),
  ];
}

/**
 * Guessing protection for change-password (API spec §3.4): `max` FAILED attempts per user per window,
 * keyed on the authenticated user id, so a stolen token cannot be used to brute-force the current
 * password. Successful changes don't count. Must run after authenticate().
 */
export function changePasswordRateLimit(options: {
  max: number;
  windowMinutes: number;
}): RequestHandler {
  return rateLimit({
    windowMs: options.windowMinutes * 60_000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rejectWithAppError,
    identifier: 'change-password-user',
    limit: options.max,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => {
      if (!req.auth) throw new Error('changePasswordRateLimit() must run after authenticate()');
      return req.auth.userId;
    },
  });
}
