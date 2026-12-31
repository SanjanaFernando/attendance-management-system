import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { testConfig } from '../helpers/config.js';

// No database connection is opened in this file, so the real ping reports "down".
// The "up" path is covered in health-db-up.test.ts (mocked ping) and, from T05, against in-memory MongoDB.
const app = createApp(testConfig());

describe('GET /api/v1/health (database not connected)', () => {
  it('returns 503 with db "down" in the success envelope shape', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      data: { status: 'degraded', db: 'down', time: expect.any(String) as string },
    });
    expect(Number.isNaN(Date.parse((res.body as { data: { time: string } }).data.time))).toBe(
      false,
    );
  });
});

describe('security headers', () => {
  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });
});

describe('request id', () => {
  it('generates a UUID X-Request-Id when none is supplied', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('generates a different id per request', async () => {
    const [a, b] = await Promise.all([
      request(app).get('/api/v1/health'),
      request(app).get('/api/v1/health'),
    ]);
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
  });

  it('echoes a safe caller-supplied X-Request-Id', async () => {
    const res = await request(app).get('/api/v1/health').set('X-Request-Id', 'client-req-12345');
    expect(res.headers['x-request-id']).toBe('client-req-12345');
  });

  it.each(['short', 'has spaces in it', 'line\\nbreak-injection-attempt', 'x'.repeat(65)])(
    'replaces an unsafe caller-supplied X-Request-Id (%j)',
    async (unsafe) => {
      const res = await request(app).get('/api/v1/health').set('X-Request-Id', unsafe);
      expect(res.headers['x-request-id']).not.toBe(unsafe);
      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    },
  );
});

describe('CORS', () => {
  it('allows a configured origin', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['access-control-expose-headers']).toContain('X-Request-Id');
  });

  it('does not allow an unknown origin', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers preflight requests for a configured origin', async () => {
    const res = await request(app)
      .options('/api/v1/health')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });
});

describe('JSON body limit', () => {
  it('rejects bodies larger than 10kb with 413', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(11 * 1024) }));
    expect(res.status).toBe(413);
  });
});
