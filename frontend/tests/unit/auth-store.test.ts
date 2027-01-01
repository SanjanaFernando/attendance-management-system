import { describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@/features/auth/auth-store';
import type { TokenStorage } from '@/lib/token-storage';
import type { UserDTO } from '@/lib/types';

const user: UserDTO = {
  id: '665f1c2ab3c4d5e6f7a8b9c0',
  employeeCode: 'LT-0001',
  fullName: 'Asha Rao',
  email: 'asha@lesstaxi.test',
  role: 'EMPLOYEE',
  status: 'ACTIVE',
  mustChangePassword: false,
  department: null,
  designation: null,
  phone: null,
  joinedOn: null,
  lastLoginAt: null,
  deactivatedAt: null,
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function memoryStorage(initial: string | null = null): TokenStorage & { value: string | null } {
  return {
    value: initial,
    read() {
      return this.value;
    },
    write(token) {
      this.value = token;
    },
    clear() {
      this.value = null;
    },
  };
}

function setup(
  saved: string | null,
  respond: (url: string, init: RequestInit) => Response | Error,
) {
  const storage = memoryStorage(saved);
  const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
    const r = respond(String(url), init ?? {});
    if (r instanceof Error) throw r;
    return r;
  });
  const store = new AuthStore({ baseUrl: 'http://api.test/api/v1', storage, fetchImpl });
  const listener = vi.fn();
  store.subscribe(listener);
  return { store, storage, fetchImpl, listener };
}

describe('AuthStore', () => {
  it('starts as loading, on the server and the client alike', () => {
    const { store } = setup(null, () => json(200, {}));
    expect(store.getSnapshot()).toEqual({ status: 'loading', user: null });
    expect(store.getServerSnapshot()).toEqual({ status: 'loading', user: null });
  });

  it('becomes anonymous when nothing is saved, without calling the API', async () => {
    const { store, fetchImpl, listener } = setup(null, () => json(200, {}));
    await store.restore();
    expect(store.getSnapshot()).toEqual({ status: 'anonymous', user: null });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalled();
  });

  it('restores a saved session after confirming it with /auth/me', async () => {
    const { store, fetchImpl } = setup('saved.jwt.token', () => json(200, { data: user }));
    await store.restore();

    expect(store.getSnapshot()).toEqual({ status: 'authenticated', user });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/api/v1/auth/me');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer saved.jwt.token');
  });

  it('drops a saved token the API rejects (expired, revoked or deactivated)', async () => {
    const { store, storage } = setup('revoked.jwt.token', () =>
      json(401, { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }),
    );
    await store.restore();
    expect(store.getSnapshot().status).toBe('anonymous');
    expect(storage.value).toBeNull();
  });

  it('keeps the token and reports unreachable when the API is down, then retries', async () => {
    let up = false;
    const { store, storage } = setup('saved.jwt.token', () =>
      up ? json(200, { data: user }) : new TypeError('Failed to fetch'),
    );

    await store.restore();
    expect(store.getSnapshot().status).toBe('unreachable');
    expect(storage.value).toBe('saved.jwt.token');

    up = true;
    await store.restore();
    expect(store.getSnapshot()).toEqual({ status: 'authenticated', user });
  });

  it('logs in: stores the token and exposes the user', async () => {
    const { store, storage, fetchImpl } = setup(null, () =>
      json(200, {
        data: { accessToken: 'new.jwt.token', tokenType: 'Bearer', expiresIn: 28800, user },
      }),
    );
    await store.restore();

    expect(await store.login('asha@lesstaxi.test', 'Passw0rd-123')).toEqual(user);
    expect(store.getSnapshot()).toEqual({ status: 'authenticated', user });
    expect(storage.value).toBe('new.jwt.token');

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(init!.body).toBe('{"email":"asha@lesstaxi.test","password":"Passw0rd-123"}');
  });

  it('sends the new token on later requests', async () => {
    const { store, fetchImpl } = setup(null, (url) =>
      url.endsWith('/auth/login')
        ? json(200, {
            data: { accessToken: 'new.jwt.token', tokenType: 'Bearer', expiresIn: 1, user },
          })
        : json(200, { data: {} }),
    );
    await store.login('a@b.co', 'x');
    await store.api.get('/attendance/me/current');
    const [, init] = fetchImpl.mock.calls[1]!;
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer new.jwt.token');
  });

  it('stays anonymous and stores nothing when login fails', async () => {
    const { store, storage } = setup(null, () =>
      json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } }),
    );
    await store.restore();
    await expect(store.login('a@b.co', 'wrong')).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(store.getSnapshot().status).toBe('anonymous');
    expect(storage.value).toBeNull();
  });

  it('logs out: clears token, storage and user', async () => {
    const { store, storage } = setup('saved.jwt.token', () => json(200, { data: user }));
    await store.restore();
    store.logout();
    expect(store.getSnapshot()).toEqual({ status: 'anonymous', user: null });
    expect(storage.value).toBeNull();
  });

  it('ends the session when a later request is rejected with 401 (e.g. deactivated mid-session)', async () => {
    let revoked = false;
    const { store, storage } = setup('saved.jwt.token', () =>
      revoked
        ? json(401, { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } })
        : json(200, { data: user }),
    );
    await store.restore();
    revoked = true;

    await expect(store.api.post('/attendance/check-in')).rejects.toMatchObject({ status: 401 });
    expect(store.getSnapshot().status).toBe('anonymous');
    expect(storage.value).toBeNull();
  });

  it('stops notifying after unsubscribe', async () => {
    const { store } = setup(null, () => json(200, {}));
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    await store.restore();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('AuthStore.changePassword', () => {
  const ok = (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/me')) return json(200, { data: user });
    if (url.endsWith('/auth/me/password') && init.method === 'PATCH') {
      return json(200, {
        data: { accessToken: 'new.token.value', tokenType: 'Bearer', expiresIn: 1 },
      });
    }
    return json(404, { error: { code: 'NOT_FOUND', message: 'x' } });
  };

  it('replaces the stored token with the new one and stays signed in', async () => {
    const { store, storage, fetchImpl } = setup('old.token.value', ok);
    await store.restore();

    await store.changePassword('Old-pass-1', 'New-pass-2');

    expect(storage.value).toBe('new.token.value');
    expect(store.getSnapshot()).toEqual({ status: 'authenticated', user });
    const [, init] = fetchImpl.mock.calls[1]!;
    expect(JSON.parse(String(init!.body))).toEqual({
      currentPassword: 'Old-pass-1',
      newPassword: 'New-pass-2',
    });
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer old.token.value');

    // The next call uses the new token.
    await store.restore();
    const [, next] = fetchImpl.mock.calls[2]!;
    expect((next!.headers as Record<string, string>).Authorization).toBe('Bearer new.token.value');
  });

  it('clears mustChangePassword after a successful change (FR-AUTH-07)', async () => {
    const pending = { ...user, mustChangePassword: true };
    const { store } = setup('old.token.value', (url, init) =>
      url.endsWith('/auth/me') ? json(200, { data: pending }) : ok(url, init),
    );
    await store.restore();
    expect(store.getSnapshot().user?.mustChangePassword).toBe(true);

    await store.changePassword('Temp-pass-1', 'New-pass-2');

    expect(store.getSnapshot()).toEqual({
      status: 'authenticated',
      user: { ...pending, mustChangePassword: false },
    });
  });

  it('keeps the session (and token) when the current password is wrong', async () => {
    const { store, storage } = setup('old.token.value', (url, init) =>
      url.endsWith('/auth/me/password')
        ? json(401, { error: { code: 'INVALID_CURRENT_PASSWORD', message: 'x' } })
        : ok(url, init),
    );
    await store.restore();

    await expect(store.changePassword('Wrong-1', 'New-pass-2')).rejects.toMatchObject({
      code: 'INVALID_CURRENT_PASSWORD',
    });
    expect(storage.value).toBe('old.token.value');
    expect(store.getSnapshot().status).toBe('authenticated');
  });

  it('signs out when the token was revoked meanwhile (401 UNAUTHENTICATED)', async () => {
    const { store, storage } = setup('old.token.value', (url, init) =>
      url.endsWith('/auth/me/password')
        ? json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } })
        : ok(url, init),
    );
    await store.restore();

    await expect(store.changePassword('Old-pass-1', 'New-pass-2')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(storage.value).toBeNull();
    expect(store.getSnapshot().status).toBe('anonymous');
  });
});
