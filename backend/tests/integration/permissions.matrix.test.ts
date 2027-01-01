import type { Router } from 'express';
import { describe, expect, it } from 'vitest';
import { API_PREFIX, createApp } from '../../src/app.js';
import { createApiRouter } from '../../src/routes.js';
import { api } from '../helpers/api.js';
import { bearer, tokenFor } from '../helpers/auth.js';
import { testConfig } from '../helpers/config.js';
import { useTestDatabase } from '../helpers/db.js';
import { createAdmin, createUser } from '../helpers/factories.js';

/**
 * The permission matrix (testing strategy §6.2, security design T1/T5): every API route, its access level,
 * and a concrete request. Admin-only rows deliberately send INVALID input, so a 403 proves the role check
 * runs before validation (API spec §4). A coverage test below fails if a route exists without a row here,
 * or a row has no route, so adding an endpoint forces a decision about who may call it.
 */
type Access = 'public' | 'authenticated' | 'admin';
type Method = 'GET' | 'POST' | 'PATCH';

interface MatrixRow {
  method: Method;
  /** The Express route pattern, as registered. */
  route: string;
  /** A concrete URL (relative to /api/v1) to call. */
  url: string;
  body?: object;
  access: Access;
}

const SOME_ID = '665f1c2ab3c4d5e6f7a8b9c0';

const MATRIX: readonly MatrixRow[] = [
  { method: 'GET', route: '/health', url: '/health', access: 'public' },
  { method: 'POST', route: '/auth/login', url: '/auth/login', body: {}, access: 'public' },
  { method: 'GET', route: '/auth/me', url: '/auth/me', access: 'authenticated' },
  {
    method: 'PATCH',
    route: '/auth/me/password',
    url: '/auth/me/password',
    body: {},
    access: 'authenticated',
  },

  { method: 'GET', route: '/employees', url: '/employees?limit=999', access: 'admin' },
  {
    method: 'POST',
    route: '/employees',
    url: '/employees',
    body: { role: 'ADMIN' },
    access: 'admin',
  },
  { method: 'GET', route: '/employees/:id', url: '/employees/not-an-id', access: 'admin' },
  {
    method: 'PATCH',
    route: '/employees/:id',
    url: `/employees/${SOME_ID}`,
    body: { status: 'INACTIVE' },
    access: 'admin',
  },
  {
    method: 'POST',
    route: '/employees/:id/deactivate',
    url: `/employees/${SOME_ID}/deactivate`,
    body: { reason: 'x' },
    access: 'admin',
  },
  {
    method: 'POST',
    route: '/employees/:id/reactivate',
    url: `/employees/${SOME_ID}/reactivate`,
    body: { reason: 'x' },
    access: 'admin',
  },
  {
    method: 'POST',
    route: '/employees/:id/reset-password',
    url: `/employees/${SOME_ID}/reset-password`,
    body: { newPassword: 'weak' },
    access: 'admin',
  },

  {
    method: 'POST',
    route: '/attendance/check-in',
    url: '/attendance/check-in',
    access: 'authenticated',
  },
  {
    method: 'POST',
    route: '/attendance/check-out',
    url: '/attendance/check-out',
    access: 'authenticated',
  },
  {
    method: 'GET',
    route: '/attendance/me/current',
    url: '/attendance/me/current',
    access: 'authenticated',
  },
  { method: 'GET', route: '/attendance/me', url: '/attendance/me', access: 'authenticated' },
  {
    method: 'GET',
    route: '/attendance',
    url: '/attendance?employeeId=not-an-id',
    access: 'admin',
  },
  {
    method: 'POST',
    route: '/attendance/:sessionId/force-close',
    url: '/attendance/not-an-id/force-close',
    access: 'admin',
  },

  // from/to missing: invalid, so a 403 proves the role check comes first.
  {
    method: 'GET',
    route: '/reports/attendance-summary',
    url: '/reports/attendance-summary',
    access: 'admin',
  },
  {
    method: 'GET',
    route: '/reports/attendance-summary/export',
    url: '/reports/attendance-summary/export?page=1',
    access: 'admin',
  },
  { method: 'GET', route: '/reports/today', url: '/reports/today?x=1', access: 'admin' },
];

// ---------------------------------------------------------------------------------------------------------

/** Walks a router (and nested module routers) and lists "METHOD /path" for every route. */
function registeredRoutes(router: Router): string[] {
  interface Layer {
    route?: { path: string; methods: Record<string, boolean> };
    handle?: { stack?: Layer[] };
  }
  const found: string[] = [];
  const walk = (stack: Layer[]) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) {
          found.push(`${method.toUpperCase()} ${layer.route.path}`);
        }
      } else if (layer.handle?.stack) {
        walk(layer.handle.stack);
      }
    }
  };
  walk((router as unknown as { stack: Layer[] }).stack);
  return found;
}

const key = (row: Pick<MatrixRow, 'method' | 'route'>) => `${row.method} ${row.route}`;

describe('permission matrix: coverage', () => {
  const routes = registeredRoutes(createApiRouter(testConfig(), API_PREFIX));

  it('lists every registered route exactly once', () => {
    expect(new Set(MATRIX.map(key)).size).toBe(MATRIX.length);
    expect([...routes].sort()).toEqual(MATRIX.map(key).sort());
  });
});

// ---------------------------------------------------------------------------------------------------------

useTestDatabase();

const config = testConfig();
const app = createApp(config);

let employeeToken: string;
let adminToken: string;

/** Collections are cleared after every test, so each test creates its own users. */
async function freshTokens(): Promise<void> {
  employeeToken = tokenFor((await createUser()).user, config);
  adminToken = tokenFor((await createAdmin()).user, config);
}

function send(row: MatrixRow, token?: string) {
  const client = api(app);
  const url = `${API_PREFIX}${row.url}`;
  let req =
    row.method === 'GET'
      ? client.get(url)
      : row.method === 'POST'
        ? client.post(url)
        : client.patch(url);
  if (token) req = req.set('Authorization', bearer(token));
  return row.body ? req.send(row.body) : req;
}

const errorCode = (body: unknown) => (body as { error?: { code: string } }).error?.code;
const label = (row: MatrixRow) => `${key(row)} [${row.access}]`;

describe('permission matrix: enforcement', () => {
  describe.each(MATRIX.map((row) => [label(row), row] as const))('%s', (_name, row) => {
    it('without a token', async () => {
      await freshTokens();
      const res = await send(row);
      if (row.access === 'public') {
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(403);
      } else {
        expect(res.status).toBe(401);
        expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
      }
    });

    it('as EMPLOYEE', async () => {
      await freshTokens();
      const res = await send(row, employeeToken);
      if (row.access === 'admin') {
        expect(res.status).toBe(403);
        expect(errorCode(res.body)).toBe('FORBIDDEN');
      } else {
        expect([401, 403]).not.toContain(res.status);
      }
    });

    it('as ADMIN', async () => {
      await freshTokens();
      const res = await send(row, adminToken);
      expect([401, 403]).not.toContain(res.status);
      expect(res.status).toBeLessThan(500);
    });
  });
});
