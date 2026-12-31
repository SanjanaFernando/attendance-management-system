import { type AppConfig, parseEnv } from '../../src/config/env.js';

/** Minimal valid environment for tests. Override individual keys per test. */
export const TEST_ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/lesstaxi-test',
  JWT_SECRET: 'test-secret-that-is-definitely-longer-than-32-chars',
  CORS_ORIGIN: 'http://localhost:3000',
  BCRYPT_COST: '4',
  // High so ordinary suites never hit the login limiter; the rate-limit suite overrides it.
  LOGIN_RATE_LIMIT_MAX: '1000',
} as const satisfies NodeJS.ProcessEnv;

export function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return parseEnv({ ...TEST_ENV, ...overrides });
}
