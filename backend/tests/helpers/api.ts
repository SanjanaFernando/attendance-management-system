import type { Express } from 'express';
import request from 'supertest';

/**
 * Things that must never appear in any API response (docs/05-security-design.md, T3).
 * Checked on the raw response text, so nested objects are caught too.
 * Fields are matched as JSON property names (`"passwordHash":`), not as bare words, so a validation
 * error that echoes a key the client sent (`Unrecognized key: "tokenVersion"`) is not a false positive.
 */
const SENSITIVE_PATTERNS: readonly (readonly [label: string, pattern: RegExp])[] = [
  ['passwordHash field', /"passwordHash"\s*:/i],
  ['tokenVersion field', /"tokenVersion"\s*:/i],
  ['bcrypt hash', /\$2[aby]\$\d{2}\$/],
];

/** Returns the labels of every sensitive pattern found in the text. */
export function findSensitiveData(text: string): string[] {
  return SENSITIVE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

/** Supertest `.expect()` callback that fails the request if the response leaks sensitive data. */
export function assertNoSensitiveData(res: { text?: string }): void {
  const found = findSensitiveData(res.text ?? '');
  if (found.length > 0) {
    throw new Error(`Response leaks sensitive data: ${found.join(', ')}`);
  }
}

type SupertestRequest = ReturnType<ReturnType<typeof request>['get']>;

/**
 * Supertest wrapper used by every integration suite.
 * Identical to `request(app)`, except that each response is checked by assertNoSensitiveData.
 */
export function api(app: Express) {
  const agent = request(app);
  const guard = (req: SupertestRequest): SupertestRequest => req.expect(assertNoSensitiveData);

  return {
    get: (url: string) => guard(agent.get(url)),
    post: (url: string) => guard(agent.post(url)),
    put: (url: string) => guard(agent.put(url)),
    patch: (url: string) => guard(agent.patch(url)),
    delete: (url: string) => guard(agent.delete(url)),
    options: (url: string) => guard(agent.options(url)),
  };
}
