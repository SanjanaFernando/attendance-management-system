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

interface ListBody {
  data: { employeeCode: string; fullName: string; email: string; status: string; role: string }[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

let adminToken: string;

beforeEach(async () => {
  adminToken = tokenFor(
    (await createAdmin({ employeeCode: 'ADM-001', fullName: 'Admin Person' })).user,
    config,
  );
});

const list = async (query = '') => {
  const res = await api(app)
    .get(`/api/v1/employees${query}`)
    .set('Authorization', bearer(adminToken));
  return { status: res.status, body: res.body as ListBody };
};

const codes = (body: ListBody) => body.data.map((u) => u.employeeCode);

describe('GET /api/v1/employees: pagination', () => {
  beforeEach(async () => {
    for (let i = 1; i <= 24; i += 1) {
      await createUser({ employeeCode: `E-${String(i).padStart(3, '0')}` });
    }
  });

  it('defaults to page 1, limit 20, sorted by employeeCode', async () => {
    const { status, body } = await list();
    expect(status).toBe(200);
    expect(body.meta).toEqual({ page: 1, limit: 20, total: 25, totalPages: 2 });
    expect(body.data).toHaveLength(20);
    expect(codes(body).slice(0, 3)).toEqual(['ADM-001', 'E-001', 'E-002']);
  });

  it('returns later pages without overlap', async () => {
    const page1 = await list('?limit=10&page=1');
    const page3 = await list('?limit=10&page=3');

    expect(page3.body.meta).toEqual({ page: 3, limit: 10, total: 25, totalPages: 3 });
    expect(page3.body.data).toHaveLength(5);
    expect(codes(page1.body).filter((c) => codes(page3.body).includes(c))).toEqual([]);
  });

  it('returns an empty page beyond the end', async () => {
    const { body } = await list('?page=9');
    expect(body.data).toEqual([]);
    expect(body.meta.total).toBe(25);
  });

  it.each(['?limit=101', '?limit=0', '?page=0', '?page=-1', '?page=abc', '?limit=1.5'])(
    'rejects invalid pagination %s',
    async (query) => {
      expect((await list(query)).status).toBe(400);
    },
  );
});

describe('GET /api/v1/employees: search and filters', () => {
  beforeEach(async () => {
    await createUser({
      employeeCode: 'LT-0042',
      fullName: 'Asha Rao',
      email: 'asha.rao@lesstaxi.test',
      department: 'Operations',
    });
    await createUser({
      employeeCode: 'LT-0043',
      fullName: 'Ravi Kumar',
      email: 'ravi@lesstaxi.test',
      department: 'Finance',
    });
    await createUser({
      employeeCode: 'LT-0044',
      fullName: 'Meera Asharani',
      email: 'meera@lesstaxi.test',
      department: 'Operations',
      status: 'INACTIVE',
    });
  });

  it.each([
    ['partial name, any case', '?search=ASHA', ['LT-0042', 'LT-0044']],
    ['partial code', '?search=0043', ['LT-0043']],
    ['partial email', '?search=ravi@', ['LT-0043']],
    ['no match', '?search=zzz', []],
  ])('searches by %s', async (_label, query, expected) => {
    const { body } = await list(query);
    expect(codes(body)).toEqual(expected);
  });

  it.each(['.*', '(', '[a-z]+', '\\', '$where'])(
    'treats regex metacharacters literally (%j)',
    async (term) => {
      const { status, body } = await list(`?search=${encodeURIComponent(term)}`);
      expect(status).toBe(200);
      expect(body.data).toEqual([]);
    },
  );

  it('filters by status', async () => {
    expect(codes((await list('?status=INACTIVE')).body)).toEqual(['LT-0044']);
    expect(codes((await list('?status=ACTIVE')).body)).toEqual(['ADM-001', 'LT-0042', 'LT-0043']);
  });

  it('filters by role', async () => {
    expect(codes((await list('?role=ADMIN')).body)).toEqual(['ADM-001']);
  });

  it('filters by exact department', async () => {
    expect(codes((await list('?department=Operations')).body)).toEqual(['LT-0042', 'LT-0044']);
    expect(codes((await list('?department=Oper')).body)).toEqual([]);
  });

  it('combines search and filters', async () => {
    expect(codes((await list('?search=asha&status=ACTIVE')).body)).toEqual(['LT-0042']);
  });

  it('includes inactive employees by default (history is preserved)', async () => {
    expect((await list()).body.meta.total).toBe(4);
  });

  it.each([
    ['?status=DELETED'],
    ['?role=ROOT'],
    ['?sort=password'],
    ['?search='],
    ['?unknown=1'],
    ['?status=ACTIVE&status=INACTIVE'],
  ])('rejects invalid query %s', async (query) => {
    expect((await list(query)).status).toBe(400);
  });
});

describe('GET /api/v1/employees: sorting', () => {
  beforeEach(async () => {
    await createUser({ employeeCode: 'B-1', fullName: 'Charlie' });
    await createUser({ employeeCode: 'C-1', fullName: 'Alice' });
    await createUser({ employeeCode: 'A-1', fullName: 'Bob' });
  });

  it.each([
    ['employeeCode', ['A-1', 'ADM-001', 'B-1', 'C-1']],
    ['-employeeCode', ['C-1', 'B-1', 'ADM-001', 'A-1']],
    ['fullName', ['ADM-001', 'C-1', 'A-1', 'B-1']],
    ['-fullName', ['B-1', 'A-1', 'C-1', 'ADM-001']],
  ])('sort=%s', async (sort, expected) => {
    expect(codes((await list(`?sort=${sort}`)).body)).toEqual(expected);
  });

  it('sort=-createdAt lists the newest first', async () => {
    expect(codes((await list('?sort=-createdAt')).body)[0]).toBe('A-1');
  });
});
