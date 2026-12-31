import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { durationToSeconds } from '../../lib/jwt.js';
import { authenticate } from '../../middleware/authenticate.js';
import { loginRateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import { loginSchemas } from './auth.schemas.js';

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

  router.get('/auth/me', authenticate({ jwtSecret: config.JWT_SECRET }), controller.me);

  return router;
}
