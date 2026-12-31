import { Router } from 'express';
import type { AppConfig } from './config/env.js';
import { createAttendanceRouter } from './modules/attendance/attendance.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { createReportsRouter } from './modules/reports/reports.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';

/** Mounts every module router. The result is served under `apiPrefix` (/api/v1). */
export function createApiRouter(config: AppConfig, apiPrefix: string): Router {
  const router = Router();
  router.use(healthRouter);
  router.use(createAuthRouter(config));
  router.use(createUsersRouter(config, apiPrefix));
  router.use(createAttendanceRouter(config));
  router.use(createReportsRouter(config));
  return router;
}
