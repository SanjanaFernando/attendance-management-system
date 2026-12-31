import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { logger } from '../lib/logger.js';

/** Accept a caller-supplied id only if it is short and safe to log (prevents log injection). */
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Full request path without the query string. `req.path` is relative to the router's mount point
 * (e.g. "/health" instead of "/api/v1/health"), so log paths are taken from `originalUrl` instead.
 */
export function requestPath(originalUrl: string): string {
  const queryStart = originalUrl.indexOf('?');
  return queryStart === -1 ? originalUrl : originalUrl.slice(0, queryStart);
}

export interface RequestContextOptions {
  logRequests: boolean;
}

/**
 * Assigns `req.requestId`, echoes it as `X-Request-Id`, and writes one log line when the response finishes.
 * Only the path is logged: no query string, headers or body.
 */
export function requestContext(options: RequestContextOptions): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);

    if (options.logRequests) {
      const startedAt = process.hrtime.bigint();
      res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        logger.info('http.request', {
          requestId: req.requestId,
          method: req.method,
          path: requestPath(req.originalUrl),
          status: res.statusCode,
          durationMs: Math.round(durationMs * 10) / 10,
        });
      });
    }

    next();
  };
}
