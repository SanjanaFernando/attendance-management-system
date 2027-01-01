import { describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { PER_IP_MULTIPLIER } from '../../../src/middleware/rate-limit.js';
import { api } from '../../helpers/api.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createUser } from '../../helpers/factories.js';

useTestDatabase();

const MAX = 3;
/** A fresh app per test gives fresh in-memory limiter stores. */
const freshApp = () =>
  createApp(testConfig({ LOGIN_RATE_LIMIT_MAX: String(MAX), LOGIN_RATE_LIMIT_WINDOW_MIN: '15' }));

const loginWith = (app: ReturnType<typeof freshApp>, email: string, password: string) =>
  api(app).post('/api/v1/auth/login').send({ email, password });

describe('login rate limiting (FR-AUTH-05)', () => {
  it('blocks an IP+email after MAX failed attempts with 429, Retry-After and the error envelope', async () => {
    const app = freshApp();
    await createUser({ email: 'victim@lesstaxi.test' });

    for (let i = 0; i < MAX; i += 1) {
      expect((await loginWith(app, 'victim@lesstaxi.test', 'Wrong-pass-1')).status).toBe(401);
    }

    const blocked = await loginWith(app, 'victim@lesstaxi.test', 'Wrong-pass-1');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(15 * 60);
    expect((blocked.body as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
  });

  it('keeps blocking even with the correct password once the limit is hit', async () => {
    const app = freshApp();
    const { password } = await createUser({ email: 'victim@lesstaxi.test' });
    for (let i = 0; i < MAX; i += 1) await loginWith(app, 'victim@lesstaxi.test', 'Wrong-pass-1');

    expect((await loginWith(app, 'victim@lesstaxi.test', password)).status).toBe(429);
  });

  it('counts the email case-insensitively (no bypass by changing case)', async () => {
    const app = freshApp();
    await createUser({ email: 'victim@lesstaxi.test' });
    for (const email of ['victim@lesstaxi.test', 'VICTIM@lesstaxi.test', ' Victim@LessTaxi.test']) {
      await loginWith(app, email, 'Wrong-pass-1');
    }
    expect((await loginWith(app, 'victim@LESSTAXI.TEST', 'Wrong-pass-1')).status).toBe(429);
  });

  it('does not block a different email from the same IP', async () => {
    const app = freshApp();
    const other = await createUser({ email: 'other@lesstaxi.test' });
    for (let i = 0; i < MAX + 1; i += 1) await loginWith(app, 'victim@lesstaxi.test', 'Wrong-1a');

    expect((await loginWith(app, 'other@lesstaxi.test', other.password)).status).toBe(200);
  });

  it('does not count successful logins', async () => {
    const app = freshApp();
    const { password } = await createUser({ email: 'regular@lesstaxi.test' });

    for (let i = 0; i < MAX * 2; i += 1) {
      expect((await loginWith(app, 'regular@lesstaxi.test', password)).status).toBe(200);
    }
  });

  it('limits one IP spraying many emails', async () => {
    const app = freshApp();
    const perIpLimit = MAX * PER_IP_MULTIPLIER;

    // Each attempt uses a new email, so only the per-IP limiter can stop it.
    for (let i = 0; i < perIpLimit; i += 1) {
      expect((await loginWith(app, `spray${i}@lesstaxi.test`, 'Wrong-pass-1')).status).toBe(401);
    }
    const blocked = await loginWith(app, 'spray-last@lesstaxi.test', 'Wrong-pass-1');
    expect(blocked.status).toBe(429);
  });

  it('also limits malformed requests (runs before validation)', async () => {
    const app = freshApp();
    for (let i = 0; i < MAX; i += 1) {
      expect((await loginWith(app, 'victim@lesstaxi.test', '')).status).toBe(400);
    }
    expect((await loginWith(app, 'victim@lesstaxi.test', '')).status).toBe(429);
  });

  it('sends standard RateLimit headers', async () => {
    const app = freshApp();
    const res = await loginWith(app, 'someone@lesstaxi.test', 'Wrong-pass-1');
    expect(res.headers['ratelimit-policy']).toBeDefined();
    expect(res.headers['ratelimit']).toBeDefined();
  });
});

describe('TRUST_PROXY (deployment behind a reverse proxy, T29)', () => {
  const appWith = (trustProxy: string) =>
    createApp(testConfig({ LOGIN_RATE_LIMIT_MAX: String(MAX), TRUST_PROXY: trustProxy }));
  const loginFrom = (app: ReturnType<typeof appWith>, ip: string) =>
    api(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email: 'victim@lesstaxi.test', password: 'Wrong-pass-1' });

  it('with TRUST_PROXY=1, limits each forwarded client IP separately', async () => {
    const app = appWith('1');
    await createUser({ email: 'victim@lesstaxi.test' });
    for (let i = 0; i < MAX; i += 1) await loginFrom(app, '203.0.113.10');

    expect((await loginFrom(app, '203.0.113.10')).status).toBe(429);
    expect((await loginFrom(app, '203.0.113.20')).status).toBe(401);
  });

  it('with TRUST_PROXY=0 (default), ignores a client-sent X-Forwarded-For (no spoofed bypass)', async () => {
    const app = appWith('0');
    await createUser({ email: 'victim@lesstaxi.test' });
    for (let i = 0; i < MAX; i += 1) await loginFrom(app, `203.0.113.${i + 1}`);

    expect((await loginFrom(app, '203.0.113.99')).status).toBe(429);
  });

  it('rejects an out-of-range TRUST_PROXY', () => {
    expect(() => testConfig({ TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
  });
});
