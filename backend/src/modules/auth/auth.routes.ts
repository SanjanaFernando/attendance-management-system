import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { durationToSeconds } from '../../lib/jwt.js';
import { authenticate } from '../../middleware/authenticate.js';
import { changePasswordRateLimit, loginRateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import { changePasswordSchemas, loginSchemas } from './auth.schemas.js';

export function createAuthRouter(config: AppConfig): Router {
  const controller = createAuthController({
    jwtSecret: config.JWT_SECRET,
    jwtExpiresInSeconds: durationToSeconds(config.JWT_EXPIRES_IN),
    bcryptCost: config.BCRYPT_COST,
  });

  const router = Router();

  router.post(
    '/auth/login',
    ...loginRateLimit({
      maxPerEmail: config.LOGIN_RATE_LIMIT_MAX,
      windowMinutes: config.LOGIN_RATE_LIMIT_WINDOW_MIN,
    }),
    validate(loginSchemas),
    controller.login,
  );

  // The two routes a user with an admin-set temporary password may use: they must be able to see
  // who they are and change the password (FR-AUTH-07). Every other route refuses them.
  const requireToken = authenticate({
    jwtSecret: config.JWT_SECRET,
    allowPendingPasswordChange: true,
  });

  router.get('/auth/me', requireToken, controller.me);

  // authenticate runs first, so the limiter can key on the verified user id rather than on input.
  router.patch(
    '/auth/me/password',
    requireToken,
    changePasswordRateLimit({
      max: config.LOGIN_RATE_LIMIT_MAX,
      windowMinutes: config.LOGIN_RATE_LIMIT_WINDOW_MIN,
    }),
    validate(changePasswordSchemas),
    controller.changePassword,
  );

  return router;
}
