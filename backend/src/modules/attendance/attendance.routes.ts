import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { createAttendanceController } from './attendance.controller.js';
import {
  checkInSchemas,
  checkOutSchemas,
  currentAttendanceSchemas,
  forceCloseSchemas,
  listSessionsSchemas,
  myHistorySchemas,
} from './attendance.schemas.js';

/**
 * /attendance: every route requires an authenticated, active user (applied once at router level).
 * Self-service routes take no user id from the client: the user is always the token's subject.
 * Admin-only routes add authorize('ADMIN') before validation (checked by the permission matrix).
 */
export function createAttendanceRouter(config: AppConfig): Router {
  const controller = createAttendanceController({ timeZone: config.APP_TIMEZONE });

  const router = Router();
  router.use('/attendance', authenticate({ jwtSecret: config.JWT_SECRET }));

  // Self-service (any active user)
  router.post('/attendance/check-in', validate(checkInSchemas), controller.checkIn);
  router.post('/attendance/check-out', validate(checkOutSchemas), controller.checkOut);
  router.get('/attendance/me/current', validate(currentAttendanceSchemas), controller.current);
  router.get('/attendance/me', validate(myHistorySchemas), controller.myHistory);

  // Admin only
  router.get('/attendance', authorize('ADMIN'), validate(listSessionsSchemas), controller.list);
  router.post(
    '/attendance/:sessionId/force-close',
    authorize('ADMIN'),
    validate(forceCloseSchemas),
    controller.forceClose,
  );

  return router;
}
