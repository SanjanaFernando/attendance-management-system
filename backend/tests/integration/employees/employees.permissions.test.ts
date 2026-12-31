import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);
const SOME_ID = '665f1c2ab3c4d5e6f7a8b9c0';

/** Every /employees route, with a request that would be invalid if it reached validation. */
const ROUTES = [
  ['GET', '/api/v1/employees?limit=999', undefined],
  ['POST', '/api/v1/employees', { role: 'ADMIN' }],
  ['GET', `/api/v1/employees/${SOME_ID}`, undefined],
  ['GET', '/api/v1/employees/not-an-id', undefined],
  ['PATCH', `/api/v1/employees/${SOME_ID}`, { status: 'INACTIVE' }],
  ['POST', `/api/v1/employees/${SOME_ID}/deactivate`, { reason: 'x' }],
] as const;

function send(method: string, url: string, body: object | undefined, token?: string) {
  const client = api(app);
  let req =
    method === 'GET' ? client.get(url) : method === 'POST' ? client.post(url) : client.patch(url);
  if (token) req = req.set('Authorization', bearer(token));
  return body ? req.send(body) : req;
}

const errorCode = (body: unknown) => (body as { error: { code: string } }).error.code;

describe('/employees permissions (T5, FR-EMP)', () => {
  let employeeToken: string;
  let adminToken: string;

  beforeEach(async () => {
    employeeToken = tokenFor((await createUser()).user, config);
    adminToken = tokenFor((await createAdmin()).user, config);
  });

  it.each(ROUTES)('%s %s without a token -> 401', async (method, url, body) => {
    const res = await send(method, url, body);
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
  });

  it.each(ROUTES)(
    '%s %s as EMPLOYEE -> 403, checked before validation',
    async (method, url, body) => {
      const res = await send(method, url, body, employeeToken);
      expect(res.status).toBe(403);
      expect(errorCode(res.body)).toBe('FORBIDDEN');
    },
  );

  it.each(ROUTES)('%s %s as ADMIN reaches validation or the handler', async (method, url, body) => {
    const res = await send(method, url, body, adminToken);
    expect([200, 400, 404]).toContain(res.status);
  });
});
