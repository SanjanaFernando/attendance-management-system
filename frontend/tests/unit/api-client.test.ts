import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, isApiError } from '@/lib/api-client';

const BASE = 'http://localhost:4000/api/v1';

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function setup(options: { token?: string | null; response?: Response | Error } = {}) {
  const fetchImpl = vi.fn<typeof fetch>(async () => {
    const r = options.response ?? jsonResponse(200, { data: { ok: true } });
    if (r instanceof Error) throw r;
    return r;
  });
  const onUnauthorized = vi.fn();
  const client = createApiClient({
    baseUrl: BASE,
    getToken: () => options.token ?? null,
    onUnauthorized,
    fetchImpl,
  });
  const call = (i = 0) => {
    const [url, init] = fetchImpl.mock.calls[i]!;
    return { url: String(url), init: init!, headers: init!.headers as Record<string, string> };
  };
  return { client, fetchImpl, onUnauthorized, call };
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(ApiError);
    return err as ApiError;
  }
  throw new Error('expected the request to fail');
}

describe('requests', () => {
  it('joins base URL and path and adds the bearer token', async () => {
    const { client, call } = setup({ token: 'abc.def.ghi' });
    await client.get('/auth/me');

    expect(call().url).toBe(`${BASE}/auth/me`);
    expect(call().init.method).toBe('GET');
    expect(call().headers).toEqual({
      Accept: 'application/json',
      Authorization: 'Bearer abc.def.ghi',
    });
    expect(call().init.body).toBeUndefined();
  });

  it('sends no Authorization header without a token', async () => {
    const { client, call } = setup({ token: null });
    await client.get('/health');
    expect(call().headers).not.toHaveProperty('Authorization');
  });

  it.each([
    [`${BASE}/`, '/auth/me'],
    [`${BASE}/`, 'auth/me'],
    [BASE, 'auth/me'],
    [`${BASE}//`, '//auth/me'],
  ])('joins base %s and path %s with exactly one slash', async (baseUrl, path) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(200, { data: 1 }));
    await createApiClient({ baseUrl, getToken: () => null, fetchImpl }).get(path);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe(`${BASE}/auth/me`);
  });

  it('builds the query string and skips empty values', async () => {
    const { client, call } = setup();
    await client.get('/employees', {
      query: { search: 'asha rao', page: 2, status: undefined, role: null, department: '' },
    });
    expect(call().url).toBe(`${BASE}/employees?search=asha+rao&page=2`);
  });

  it('sends JSON bodies with a Content-Type', async () => {
    const { client, call } = setup();
    await client.post('/auth/login', { body: { email: 'a@b.co', password: 'x' } });

    expect(call().init.method).toBe('POST');
    expect(call().headers['Content-Type']).toBe('application/json');
    expect(call().init.body).toBe('{"email":"a@b.co","password":"x"}');
  });

  it('sends POST without a body (check-in) as a plain request', async () => {
    const { client, call } = setup({ token: 't.t.t' });
    await client.post('/attendance/check-in');
    expect(call().init.body).toBeUndefined();
    expect(call().headers).not.toHaveProperty('Content-Type');
  });

  it('passes an AbortSignal through', async () => {
    const { client, call } = setup();
    const controller = new AbortController();
    await client.get('/health', { signal: controller.signal });
    expect(call().init.signal).toBe(controller.signal);
  });
});

describe('success responses', () => {
  it('returns the data and meta envelope', async () => {
    const body = { data: [{ id: '1' }], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } };
    const { client } = setup({ response: jsonResponse(200, body) });

    const result = await client.get<{ id: string }[], typeof body.meta>('/employees');
    expect(result).toEqual(body);
  });

  it('returns undefined data for 204 No Content', async () => {
    const { client } = setup({ response: new Response(null, { status: 204 }) });
    expect(await client.post('/employees/1/reset-password', { body: {} })).toEqual({
      data: undefined,
      meta: undefined,
    });
  });
});

describe('error responses', () => {
  it('turns the error envelope into an ApiError', async () => {
    const { client } = setup({
      response: jsonResponse(409, {
        error: {
          code: 'ALREADY_CHECKED_IN',
          message: 'You already have an open attendance session',
          details: { openSession: { id: 's1' } },
          requestId: 'req-123',
        },
      }),
    });

    const err = await rejection(client.post('/attendance/check-in'));
    expect(err).toMatchObject({
      status: 409,
      code: 'ALREADY_CHECKED_IN',
      message: 'You already have an open attendance session',
      details: { openSession: { id: 's1' } },
      requestId: 'req-123',
      retryAfterSeconds: null,
    });
    expect(isApiError(err)).toBe(true);
  });

  it('reads Retry-After on 429', async () => {
    const { client } = setup({
      response: jsonResponse(
        429,
        { error: { code: 'RATE_LIMITED', message: 'Too many requests', requestId: 'r' } },
        { 'Retry-After': '840' },
      ),
    });
    expect((await rejection(client.post('/auth/login', { body: {} }))).retryAfterSeconds).toBe(840);
  });

  it('falls back to the X-Request-Id header', async () => {
    const { client } = setup({
      response: jsonResponse(
        404,
        { error: { code: 'NOT_FOUND', message: 'Route not found' } },
        { 'X-Request-Id': 'from-header' },
      ),
    });
    expect((await rejection(client.get('/nope'))).requestId).toBe('from-header');
  });

  it('calls onUnauthorized for a 401 on an authenticated request (revoked session)', async () => {
    const { client, onUnauthorized } = setup({
      token: 'old.token.here',
      response: jsonResponse(401, {
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
      }),
    });
    const err = await rejection(client.get('/auth/me'));
    expect(err.code).toBe('UNAUTHENTICATED');
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('does not call onUnauthorized for a failed login (no token sent)', async () => {
    const { client, onUnauthorized } = setup({
      token: null,
      response: jsonResponse(401, {
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      }),
    });
    expect((await rejection(client.post('/auth/login', { body: {} }))).code).toBe(
      'INVALID_CREDENTIALS',
    );
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not call onUnauthorized for a wrong current password (the session is still valid)', async () => {
    const { client, onUnauthorized } = setup({
      token: 't.t.t',
      response: jsonResponse(401, {
        error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect' },
      }),
    });
    const err = await rejection(client.patch('/auth/me/password', { body: {} }));
    expect(err.code).toBe('INVALID_CURRENT_PASSWORD');
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not call onUnauthorized for 403', async () => {
    const { client, onUnauthorized } = setup({
      token: 't.t.t',
      response: jsonResponse(403, { error: { code: 'FORBIDDEN', message: 'No' } }),
    });
    await rejection(client.get('/employees'));
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('reports a network failure as NETWORK_ERROR with status 0', async () => {
    const { client } = setup({ response: new TypeError('Failed to fetch') });
    const err = await rejection(client.get('/health'));
    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(err.cause).toBeInstanceOf(TypeError);
  });

  it('reports a non-JSON response (e.g. a proxy error page) as BAD_RESPONSE', async () => {
    const { client } = setup({
      response: new Response('<html>502 Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    });
    expect(await rejection(client.get('/health'))).toMatchObject({
      status: 502,
      code: 'BAD_RESPONSE',
    });
  });

  it('reports JSON without an error envelope as BAD_RESPONSE', async () => {
    const { client } = setup({ response: jsonResponse(500, { oops: true }) });
    expect((await rejection(client.get('/health'))).code).toBe('BAD_RESPONSE');
  });

  it('re-throws aborts unchanged instead of wrapping them', async () => {
    const { client } = setup({ response: new DOMException('Aborted', 'AbortError') });
    await expect(client.get('/health')).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('createApiClient: download', () => {
  const csv = () =>
    new Response('\uFEFFa,b\r\n1,2\r\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition':
          'attachment; filename="attendance-summary_2026-03-01_2026-03-31.csv"',
      },
    });

  it('sends the token, query and Accept header, and returns the file and its name', async () => {
    const { client, call } = setup({ token: 'a.b.c', response: csv() });

    const { blob, filename } = await client.download('/reports/attendance-summary/export', {
      query: { from: '2026-03-01', to: '2026-03-31', employeeId: undefined },
      accept: 'text/csv',
    });

    expect(call().url).toBe(
      `${BASE}/reports/attendance-summary/export?from=2026-03-01&to=2026-03-31`,
    );
    expect(call().init.method).toBe('GET');
    expect(call().headers).toMatchObject({ Accept: 'text/csv', Authorization: 'Bearer a.b.c' });
    expect(filename).toBe('attendance-summary_2026-03-01_2026-03-31.csv');
    expect(await blob.text()).toContain('a,b\r\n1,2');
  });

  it('returns a null filename without Content-Disposition', async () => {
    const { client } = setup({ response: new Response('x', { status: 200 }) });
    expect((await client.download('/f', { accept: 'text/csv' })).filename).toBeNull();
  });

  it('turns a JSON error envelope into ApiError, and a revoked session into onUnauthorized', async () => {
    const { client, onUnauthorized } = setup({
      token: 'a.b.c',
      response: jsonResponse(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }),
    });
    const err = await rejection(client.download('/f', { accept: 'text/csv' }));
    expect(err.code).toBe('UNAUTHENTICATED');
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
});
