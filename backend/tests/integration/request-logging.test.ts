import express, { Router } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/lib/logger.js';
import { requestContext, requestPath } from '../../src/middleware/request-context.js';
import { api } from '../helpers/api.js';

describe('requestPath', () => {
  it.each([
    ['/api/v1/health', '/api/v1/health'],
    ['/api/v1/employees?search=asha&page=2', '/api/v1/employees'],
    ['/', '/'],
    ['/x?', '/x'],
  ])('%s -> %s', (url, expected) => {
    expect(requestPath(url)).toBe(expected);
  });
});

describe('request logging', () => {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ data: 'ok' });
  });

  const app = express();
  app.use(requestContext({ logRequests: true }));
  app.use('/api/v1', router);

  it('logs the full path (including the mount prefix) without the query string', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined);

    const res = await api(app).get('/api/v1/health?token=should-not-be-logged');
    // The log line is written on 'finish', which can land just after the client sees the response.
    await vi.waitFor(() => expect(infoSpy).toHaveBeenCalled());

    const [event, fields] = infoSpy.mock.calls[0]!;
    expect(event).toBe('http.request');
    expect(fields).toMatchObject({
      requestId: res.headers['x-request-id'],
      method: 'GET',
      path: '/api/v1/health',
      status: 200,
      durationMs: expect.any(Number) as number,
    });
    expect(JSON.stringify(fields)).not.toContain('should-not-be-logged');
  });

  it('does not log when disabled', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    const quiet = express();
    quiet.use(requestContext({ logRequests: false }));
    quiet.get('/x', (_req, res) => {
      res.json({});
    });

    await api(quiet).get('/x');
    expect(infoSpy).not.toHaveBeenCalled();
  });
});
