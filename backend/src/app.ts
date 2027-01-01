import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './middleware/not-found.js';
import { requestContext } from './middleware/request-context.js';
import { createApiRouter } from './routes.js';

export const API_PREFIX = '/api/v1';
export const JSON_BODY_LIMIT = '10kb';

/**
 * Builds the Express application without starting a server or touching the database,
 * so tests can exercise it with Supertest.
 */
export function createApp(config: AppConfig): Express {
  const app = express();

  app.disable('x-powered-by');
  // Lets req.ip (used by the login rate limiter) come from X-Forwarded-For, but only through
  // TRUST_PROXY known hops, so a client cannot spoof its IP by sending the header itself.
  if (config.TRUST_PROXY > 0) app.set('trust proxy', config.TRUST_PROXY);

  app.use(requestContext({ logRequests: config.NODE_ENV !== 'test' }));
  app.use(helmet());
  app.use(
    cors({
      origin: [...config.CORS_ORIGIN],
      credentials: false,
      exposedHeaders: ['X-Request-Id', 'Location', 'Retry-After'],
    }),
  );
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use(API_PREFIX, createApiRouter(config, API_PREFIX));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
