import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from '../../../src/config/env.js';
import { TEST_ENV } from '../../helpers/config.js';

function issuesFor(env: NodeJS.ProcessEnv): readonly string[] {
  try {
    parseEnv(env);
  } catch (err) {
    if (err instanceof EnvValidationError) return err.issues;
    throw err;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('accepts a minimal valid environment and applies defaults', () => {
    const config = parseEnv({
      ...TEST_ENV,
      NODE_ENV: undefined,
      BCRYPT_COST: undefined,
      LOGIN_RATE_LIMIT_MAX: undefined,
    });

    expect(config).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      JWT_EXPIRES_IN: '8h',
      BCRYPT_COST: 12,
      APP_TIMEZONE: 'Asia/Kolkata',
      MAX_SESSION_HOURS: 16,
      LOGIN_RATE_LIMIT_MAX: 5,
      LOGIN_RATE_LIMIT_WINDOW_MIN: 15,
      TRUST_PROXY: 0,
      CORS_ORIGIN: ['http://localhost:3000'],
    });
  });

  it('coerces numeric strings', () => {
    const config = parseEnv({ ...TEST_ENV, PORT: '8080', MAX_SESSION_HOURS: '12' });
    expect(config.PORT).toBe(8080);
    expect(config.MAX_SESSION_HOURS).toBe(12);
  });

  it('splits and trims a comma-separated CORS_ORIGIN', () => {
    const config = parseEnv({
      ...TEST_ENV,
      CORS_ORIGIN: ' http://localhost:3000 , https://hr.lesstaxi.example ,',
    });
    expect(config.CORS_ORIGIN).toEqual(['http://localhost:3000', 'https://hr.lesstaxi.example']);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseEnv(TEST_ENV))).toBe(true);
  });

  it.each([
    ['MONGODB_URI', { MONGODB_URI: undefined }],
    ['JWT_SECRET', { JWT_SECRET: undefined }],
    ['CORS_ORIGIN', { CORS_ORIGIN: undefined }],
  ])('rejects a missing %s', (key, override) => {
    expect(issuesFor({ ...TEST_ENV, ...override }).some((i) => i.startsWith(`${key}:`))).toBe(true);
  });

  it('rejects a JWT_SECRET shorter than 32 characters', () => {
    expect(issuesFor({ ...TEST_ENV, JWT_SECRET: 'too-short' })).toContain(
      'JWT_SECRET: must be at least 32 characters',
    );
  });

  it('rejects the .env.example placeholder secret', () => {
    const issues = issuesFor({
      ...TEST_ENV,
      JWT_SECRET: 'replace-with-a-long-random-secret-of-at-least-32-chars',
    });
    expect(issues).toContain('JWT_SECRET: must be changed from the .env.example placeholder');
  });

  it('never includes secret values in the error message', () => {
    const secret = 'short-secret-value';
    try {
      parseEnv({ ...TEST_ENV, JWT_SECRET: secret });
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain(secret);
    }
  });

  it.each(['postgres://localhost/db', 'localhost:27017', ''])(
    'rejects a non-MongoDB URI (%j)',
    (uri) => {
      expect(
        issuesFor({ ...TEST_ENV, MONGODB_URI: uri }).some((i) => i.startsWith('MONGODB_URI:')),
      ).toBe(true);
    },
  );

  it('accepts mongodb+srv URIs', () => {
    expect(() =>
      parseEnv({ ...TEST_ENV, MONGODB_URI: 'mongodb+srv://u:p@cluster0.example.net/lesstaxi' }),
    ).not.toThrow();
  });

  it('rejects an invalid IANA timezone', () => {
    expect(issuesFor({ ...TEST_ENV, APP_TIMEZONE: 'Mars/Olympus_Mons' })).toContain(
      'APP_TIMEZONE: must be a valid IANA timezone, e.g. Asia/Kolkata',
    );
  });

  it.each([
    'localhost:3000',
    'http://localhost:3000/',
    'http://localhost:3000/app',
    'ftp://x.example',
  ])('rejects a CORS entry that is not a bare http(s) origin (%j)', (origin) => {
    expect(
      issuesFor({ ...TEST_ENV, CORS_ORIGIN: origin }).some((i) => i.startsWith('CORS_ORIGIN')),
    ).toBe(true);
  });

  it('rejects an empty CORS_ORIGIN list', () => {
    expect(issuesFor({ ...TEST_ENV, CORS_ORIGIN: ' , ' })).toContain(
      'CORS_ORIGIN: must list at least one origin',
    );
  });

  it.each(['8', '8 hours', 'h8'])('rejects a malformed JWT_EXPIRES_IN (%j)', (value) => {
    expect(issuesFor({ ...TEST_ENV, JWT_EXPIRES_IN: value })).toContain(
      'JWT_EXPIRES_IN: must look like 30m, 8h or 1d',
    );
  });

  it('rejects BCRYPT_COST below 10 in production but allows it in test', () => {
    expect(issuesFor({ ...TEST_ENV, NODE_ENV: 'production', BCRYPT_COST: '4' })).toContain(
      'BCRYPT_COST: must be at least 10 in production',
    );
    expect(parseEnv({ ...TEST_ENV, NODE_ENV: 'test', BCRYPT_COST: '4' }).BCRYPT_COST).toBe(4);
  });

  it('rejects an unknown NODE_ENV and an out-of-range PORT', () => {
    const issues = issuesFor({ ...TEST_ENV, NODE_ENV: 'staging', PORT: '70000' });
    expect(issues.some((i) => i.startsWith('NODE_ENV:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('PORT:'))).toBe(true);
  });
});
