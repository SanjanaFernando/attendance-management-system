import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { createUsersController } from './users.controller.js';
import {
  createEmployeeSchemas,
  deactivateEmployeeSchemas,
  getEmployeeSchemas,
  listEmployeesSchemas,
  reactivateEmployeeSchemas,
  resetPasswordSchemas,
  updateEmployeeSchemas,
} from './users.schemas.js';

/**
 * /employees: admin only. Authentication and the ADMIN check are applied once at router level, before
 * validation, so no route can forget them and employees get 403 without learning anything about schemas.
 */
export function createUsersRouter(config: AppConfig, apiPrefix: string): Router {
  const controller = createUsersController({ bcryptCost: config.BCRYPT_COST, apiPrefix });

  const router = Router();
  router.use('/employees', authenticate({ jwtSecret: config.JWT_SECRET }), authorize('ADMIN'));

  router.get('/employees', validate(listEmployeesSchemas), controller.list);
  router.post('/employees', validate(createEmployeeSchemas), controller.create);
  router.get('/employees/:id', validate(getEmployeeSchemas), controller.getOne);
  router.patch('/employees/:id', validate(updateEmployeeSchemas), controller.update);
  router.post(
    '/employees/:id/deactivate',
    validate(deactivateEmployeeSchemas),
    controller.deactivate,
  );
  router.post(
    '/employees/:id/reactivate',
    validate(reactivateEmployeeSchemas),
    controller.reactivate,
  );
  router.post(
    '/employees/:id/reset-password',
    validate(resetPasswordSchemas),
    controller.resetPassword,
  );

  return router;
}
