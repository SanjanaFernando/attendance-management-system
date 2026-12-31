import { Router } from 'express';
import { healthRouter } from './modules/health/health.routes.js';

/** Mounts every module router. The result is served under /api/v1. */
export function createApiRouter(): Router {
  const router = Router();
  router.use(healthRouter);
  return router;
}
