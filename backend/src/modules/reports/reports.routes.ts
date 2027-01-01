import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { createReportsController } from './reports.controller.js';
import { attendanceSummarySchemas, summaryExportSchemas, todaySchemas } from './reports.schemas.js';

/** /reports: admin only, enforced once at router level before validation. */
export function createReportsRouter(config: AppConfig): Router {
  const controller = createReportsController({
    maxSessionHours: config.MAX_SESSION_HOURS,
    timeZone: config.APP_TIMEZONE,
  });

  const router = Router();
  router.use('/reports', authenticate({ jwtSecret: config.JWT_SECRET }), authorize('ADMIN'));

  router.get(
    '/reports/attendance-summary',
    validate(attendanceSummarySchemas),
    controller.attendanceSummary,
  );
  router.get(
    '/reports/attendance-summary/export',
    validate(summaryExportSchemas),
    controller.exportSummary,
  );
  router.get('/reports/today', validate(todaySchemas), controller.today);

  return router;
}
