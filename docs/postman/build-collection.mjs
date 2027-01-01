// Generates the Postman collection and environment in this folder.
// Run from the repo root: node docs/postman/build-collection.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const here = dirname(fileURLToPath(import.meta.url));

/** Writes `data` as Prettier-formatted JSON, so the output passes `npm run format:check` as generated. */
async function writeJson(file, data) {
  const path = join(here, file);
  const options = await resolveConfig(path);
  writeFileSync(path, await format(JSON.stringify(data, null, 2), { ...options, filepath: path }));
}

const bearer = (tokenVar) => ({
  type: 'bearer',
  bearer: [{ key: 'token', value: `{{${tokenVar}}}`, type: 'string' }],
});

const test = (lines) => [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];

const json = (obj) => ({
  mode: 'raw',
  raw: JSON.stringify(obj, null, 2),
  options: { raw: { language: 'json' } },
});

const req = ({ name, method, path, query = [], body, auth, events, description }) => {
  const segments = path.split('/').filter(Boolean);
  const item = {
    name,
    request: {
      method,
      header: body ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      url: {
        raw:
          `{{baseUrl}}/${segments.join('/')}` +
          (query.some((q) => !q.disabled)
            ? '?' +
              query
                .filter((q) => !q.disabled)
                .map((q) => `${q.key}=${q.value}`)
                .join('&')
            : ''),
        host: ['{{baseUrl}}'],
        path: segments,
        ...(query.length ? { query } : {}),
      },
      ...(body !== undefined ? { body: json(body) } : {}),
      ...(auth ? { auth } : {}),
      ...(description ? { description } : {}),
    },
    response: [],
  };
  if (events) item.event = events;
  return item;
};

const q = (key, value, description, disabled = true) => ({ key, value, description, disabled });

const paging = [
  q('page', '1', 'Page number, min 1 (default 1)'),
  q('limit', '20', '1–100 (default 20)'),
];

const saveToken = (varName) =>
  test([
    'pm.test("status 200", () => pm.response.to.have.status(200));',
    'const token = pm.response.json()?.data?.accessToken;',
    `if (token) pm.environment.set("${varName}", token);`,
  ]);

const collection = {
  info: {
    name: 'LessTaxi HR & Attendance API',
    description:
      'All REST endpoints under /api/v1.\n\n' +
      'Setup: import the environment file too, select it, fill in adminEmail/adminPassword ' +
      '(and employeeEmail/employeePassword), then run "Auth → Login (admin)" and "Auth → Login (employee)". ' +
      'The login requests save adminToken / employeeToken automatically. "Create employee" saves employeeId, ' +
      '"Check in" saves sessionId.\n\n' +
      'Timestamps are always server-generated: check-in, check-out, force-close, deactivate and reactivate take an ' +
      'empty body, and any extra field returns 400. Dates are YYYY-MM-DD.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [{ key: 'baseUrl', value: 'http://localhost:4000/api/v1' }],
  item: [
    {
      name: 'Health',
      item: [
        req({ name: 'Health check', method: 'GET', path: '/health', auth: { type: 'noauth' } }),
      ],
    },
    {
      name: 'Auth',
      item: [
        req({
          name: 'Login (admin)',
          method: 'POST',
          path: '/auth/login',
          auth: { type: 'noauth' },
          body: { email: '{{adminEmail}}', password: '{{adminPassword}}' },
          events: saveToken('adminToken'),
          description:
            'Rate-limited per email and IP. Returns { data: { accessToken, tokenType, expiresIn, user } }. ' +
            'If user.mustChangePassword is true, only GET /auth/me and PATCH /auth/me/password work until the password is changed (other routes: 403 PASSWORD_CHANGE_REQUIRED).',
        }),
        req({
          name: 'Login (employee)',
          method: 'POST',
          path: '/auth/login',
          auth: { type: 'noauth' },
          body: { email: '{{employeeEmail}}', password: '{{employeePassword}}' },
          events: saveToken('employeeToken'),
        }),
        req({
          name: 'Get current user',
          method: 'GET',
          path: '/auth/me',
          auth: bearer('employeeToken'),
        }),
        req({
          name: 'Change own password',
          method: 'PATCH',
          path: '/auth/me/password',
          auth: bearer('employeeToken'),
          body: { currentPassword: '{{employeePassword}}', newPassword: 'NewPassw0rd' },
          events: saveToken('employeeToken'),
          description:
            'New password: at least 8 characters with a letter and a digit, different from the current one. ' +
            'Revokes all existing tokens and returns a fresh one (saved to employeeToken). ' +
            'Remember to update employeePassword in the environment afterwards.',
        }),
      ],
    },
    {
      name: 'Employees (admin)',
      auth: bearer('adminToken'),
      item: [
        req({
          name: 'List employees',
          method: 'GET',
          path: '/employees',
          query: [
            q('search', 'priya', 'Matches name, email or employee code'),
            q('status', 'ACTIVE', 'ACTIVE | INACTIVE'),
            q('role', 'EMPLOYEE', 'ADMIN | EMPLOYEE'),
            q('department', 'Operations', ''),
            q('sort', 'employeeCode', 'employeeCode, fullName, createdAt; prefix - for descending'),
            ...paging,
          ],
        }),
        req({
          name: 'Create employee',
          method: 'POST',
          path: '/employees',
          body: {
            employeeCode: 'EMP-100',
            fullName: 'Test Employee',
            email: 'test.employee@example.com',
            password: 'Passw0rd123',
            role: 'EMPLOYEE',
            department: 'Operations',
            designation: 'Driver Coordinator',
            phone: '+94 77 123 4567',
            joinedOn: '2026-01-15',
          },
          events: test([
            'pm.test("status 201", () => pm.response.to.have.status(201));',
            'const id = pm.response.json()?.data?.id;',
            'if (id) pm.environment.set("employeeId", id);',
          ]),
          description:
            'Required: employeeCode (3–20 chars, A-Z 0-9 -), fullName, email, password (temporary: the employee must change it at first sign-in). role defaults to EMPLOYEE. ' +
            'Saves the new id to employeeId.',
        }),
        req({ name: 'Get employee', method: 'GET', path: '/employees/{{employeeId}}' }),
        req({
          name: 'Update employee',
          method: 'PATCH',
          path: '/employees/{{employeeId}}',
          body: { designation: 'Senior Driver Coordinator', phone: null },
          description:
            'Partial update of fullName, email, role, department, designation, phone, joinedOn (send null to clear ' +
            'optional fields). employeeCode, password and status cannot be changed here (400).',
        }),
        req({
          name: 'Deactivate employee',
          method: 'POST',
          path: '/employees/{{employeeId}}/deactivate',
          body: {},
          description: 'Empty body. Attendance history is preserved.',
        }),
        req({
          name: 'Reactivate employee',
          method: 'POST',
          path: '/employees/{{employeeId}}/reactivate',
          body: {},
        }),
        req({
          name: 'Reset employee password',
          method: 'POST',
          path: '/employees/{{employeeId}}/reset-password',
          body: { newPassword: 'TempPassw0rd' },
          description:
            "Sets a temporary password and revokes the employee's tokens. The employee must change it at next sign-in (mustChangePassword). Returns 204.",
        }),
      ],
    },
    {
      name: 'Attendance (self-service)',
      auth: bearer('employeeToken'),
      item: [
        req({
          name: 'Check in',
          method: 'POST',
          path: '/attendance/check-in',
          body: {},
          events: test([
            'pm.test("status 201", () => pm.response.to.have.status(201));',
            'const id = pm.response.json()?.data?.id;',
            'if (id) pm.environment.set("sessionId", id);',
          ]),
          description: 'Empty body; time comes from the server. 409 if a session is already open.',
        }),
        req({
          name: 'Check out',
          method: 'POST',
          path: '/attendance/check-out',
          body: {},
          description: 'Empty body. 409 if no session is open.',
        }),
        req({ name: 'Current session', method: 'GET', path: '/attendance/me/current' }),
        req({
          name: 'My attendance history',
          method: 'GET',
          path: '/attendance/me',
          query: [
            q('from', '2026-12-01', 'Work date, YYYY-MM-DD'),
            q('to', '2026-12-31', 'Work date, YYYY-MM-DD'),
            q('status', 'CLOSED', 'OPEN | CLOSED'),
            ...paging,
          ],
        }),
      ],
    },
    {
      name: 'Attendance (admin)',
      auth: bearer('adminToken'),
      item: [
        req({
          name: 'List all sessions',
          method: 'GET',
          path: '/attendance',
          query: [
            q('employeeId', '{{employeeId}}', 'Filter to one employee'),
            q('from', '2026-12-01', 'YYYY-MM-DD'),
            q('to', '2026-12-31', 'YYYY-MM-DD'),
            q('status', 'OPEN', 'OPEN | CLOSED'),
            ...paging,
          ],
        }),
        req({
          name: 'Force-close session',
          method: 'POST',
          path: '/attendance/{{sessionId}}/force-close',
          body: {},
          description: 'Empty body; the close time comes from the server.',
        }),
      ],
    },
    {
      name: 'Reports (admin)',
      auth: bearer('adminToken'),
      item: [
        req({
          name: 'Attendance summary',
          method: 'GET',
          path: '/reports/attendance-summary',
          query: [
            q('from', '2026-12-01', 'Required, YYYY-MM-DD', false),
            q('to', '2026-12-31', 'Required, YYYY-MM-DD', false),
            q('employeeId', '{{employeeId}}', ''),
            q('department', 'Operations', ''),
            ...paging,
          ],
        }),
        req({
          name: 'Export attendance summary (CSV)',
          method: 'GET',
          path: '/reports/attendance-summary/export',
          query: [
            q('from', '2026-12-01', 'Required, YYYY-MM-DD', false),
            q('to', '2026-12-31', 'Required, YYYY-MM-DD', false),
            q('employeeId', '{{employeeId}}', ''),
            q('department', 'Operations', ''),
          ],
          description: 'Returns a CSV file of the whole range (no pagination).',
        }),
        req({ name: 'Today overview', method: 'GET', path: '/reports/today' }),
      ],
    },
  ],
};

const envVar = (key, value = '', type = 'default') => ({ key, value, type, enabled: true });

const environment = (name, baseUrl) => ({
  name,
  values: [
    envVar('baseUrl', baseUrl),
    envVar('adminEmail'),
    envVar('adminPassword', '', 'secret'),
    envVar('employeeEmail'),
    envVar('employeePassword', '', 'secret'),
    envVar('adminToken', '', 'secret'),
    envVar('employeeToken', '', 'secret'),
    envVar('employeeId'),
    envVar('sessionId'),
  ],
  _postman_variable_scope: 'environment',
});

await writeJson('LessTaxi-HR-Attendance.postman_collection.json', collection);
const environments = {
  'LessTaxi-Local.postman_environment.json': environment(
    'LessTaxi Local',
    'http://localhost:4000/api/v1',
  ),
  'LessTaxi-Production.postman_environment.json': environment(
    'LessTaxi Production',
    'https://lesstaxi-api.onrender.com/api/v1',
  ),
};
for (const [file, env] of Object.entries(environments)) {
  await writeJson(file, env);
}
console.log('Wrote collection and environments.');
