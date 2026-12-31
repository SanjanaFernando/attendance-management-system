import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { createAttendanceController } from './attendance.controller.js';
import { checkInSchemas, checkOutSchemas, currentAttendanceSchemas } from './attendance.schemas.js';

/**
 * /attendance: every route requires an authenticated, active user (applied once at router level).
 * Self-service routes take no user id from the client: the user is always the token's subject.
 * Admin-only routes (T13, T23) will add authorize('ADMIN') per route.
 */
export function createAttendanceRouter(config: AppConfig): Router {
  const controller = createAttendanceController({ timeZone: config.APP_TIMEZONE });

  const router = Router();
  router.use('/attendance', authenticate({ jwtSecret: config.JWT_SECRET }));

  router.post('/attendance/check-in', validate(checkInSchemas), controller.checkIn);
  router.post('/attendance/check-out', validate(checkOutSchemas), controller.checkOut);
  router.get('/attendance/me/current', validate(currentAttendanceSchemas), controller.current);

  return router;
}
