import express, { type Express } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { AppError } from '../../src/lib/errors.js';
import { logger } from '../../src/lib/logger.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { notFound } from '../../src/middleware/not-found.js';
import { requestContext } from '../../src/middleware/request-context.js';
import { testConfig } from '../helpers/config.js';

interface ErrorBody {
  error: { code: string; message: string; details?: unknown; requestId: string };
}

/** A tiny app wired like the real one, with routes that fail in specific ways. */
function buildFailingApp(): Express {
  const app = express();
  app.use(requestContext({ logRequests: false }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/app-error', () => {
    throw new AppError('ALREADY_CHECKED_IN', undefined, { openSession: { id: 'abc' } });
  });
  app.get('/async-app-error', async () => {
    await Promise.resolve();
    throw new AppError('FORBIDDEN');
  });
  app.get('/crash', () => {
    throw new Error('secret internal detail: connection string mongodb://user:pass@host');
  });
  app.get('/async-crash', async () => {
    await Promise.resolve();
    throw new TypeError('cannot read properties of undefined');
  });
  app.get('/duplicate', () => {
    const errmsg =
      'E11000 duplicate key error collection: x.users index: uniq_email dup key: { email: "a@b.co" }';
    throw Object.assign(new Error(errmsg), { code: 11000, errmsg });
  });
  app.get('/headers-sent', (_req, res) => {
    res.status(200).write('partial');
    throw new Error('failed after streaming started');
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('central error handler', () => {
  const app = buildFailingApp();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders AppError with its status, code, message, details and requestId', async () => {
    const res = await request(app).get('/app-error').set('X-Request-Id', 'test-request-0001');
    expect(res.status).toBe(409);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      error: {
        code: 'ALREADY_CHECKED_IN',
        message: 'You already have an open attendance session',
        details: { openSession: { id: 'abc' } },
        requestId: 'test-request-0001',
      },
    });
  });

  it('handles errors thrown from async handlers (Express 5)', async () => {
    const res = await request(app).get('/async-app-error');
    expect(res.status).toBe(403);
    expect((res.body as ErrorBody).error.code).toBe('FORBIDDEN');
  });

  it('omits details when there are none', async () => {
    const res = await request(app).get('/async-app-error');
    expect((res.body as ErrorBody).error).not.toHaveProperty('details');
  });

  it.each(['/crash', '/async-crash'])(
    'hides internal errors behind a generic 500 and logs them (%s)',
    async (path) => {
      const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

      const res = await request(app).get(path);
      const body = res.body as ErrorBody;

      expect(res.status).toBe(500);
      expect(body.error.code).toBe('INTERNAL_ERROR');
      expect(body.error.message).toBe('An unexpected error occurred');
      expect(res.text).not.toMatch(/secret internal detail|mongodb:\/\/|cannot read|at .+\.ts:\d+/);

      expect(logSpy).toHaveBeenCalledOnce();
      const [event, fields] = logSpy.mock.calls[0]!;
      expect(event).toBe('http.unhandled_error');
      expect(fields).toMatchObject({ requestId: body.error.requestId, method: 'GET', path });
      expect(fields).toHaveProperty('stack');
    },
  );

  it('does not log expected 4xx errors', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    await request(app).get('/app-error');
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('maps duplicate-key errors to 409 without leaking the value', async () => {
    const res = await request(app).get('/duplicate');
    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe('DUPLICATE_EMAIL');
    expect(res.text).not.toContain('a@b.co');
  });

  it('delegates to Express when headers were already sent', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    // Express ends (or destroys) the broken response instead of writing a second, JSON one.
    const received = await request(app)
      .get('/headers-sent')
      .then(
        (res) => res.text,
        () => '', // connection destroyed: nothing was appended either
      );
    expect(received).not.toContain('INTERNAL_ERROR');
  });
});

describe('real app: not found and body parsing', () => {
  const app = createApp(testConfig());

  it('returns a JSON 404 for unknown routes without echoing the path', async () => {
    const res = await request(app).get('/api/v1/does-not-exist/<script>');
    const body = res.body as ErrorBody;
    expect(res.status).toBe(404);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).toBe('Route not found');
    expect(res.text).not.toContain('<script>');
    expect(body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('returns a JSON 404 for paths outside /api/v1', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(404);
    expect((res.body as ErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('returns a JSON 404 for a wrong method on a known path', async () => {
    const res = await request(app).delete('/api/v1/health');
    expect(res.status).toBe(404);
    expect((res.body as ErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('returns 400 INVALID_JSON for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"email": "x",');
    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).error.code).toBe('INVALID_JSON');
    expect(res.text).not.toMatch(/Unexpected|position/);
  });

  it('returns 413 PAYLOAD_TOO_LARGE for bodies over 10kb', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(11 * 1024) }));
    expect(res.status).toBe(413);
    expect((res.body as ErrorBody).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('keeps security headers on error responses', async () => {
    const res = await request(app).get('/nope');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
