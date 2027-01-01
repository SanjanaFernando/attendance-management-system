import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { AuthProvider } from '@/features/auth/auth-context';
import { AuthStore } from '@/features/auth/auth-store';
import type { TokenStorage } from '@/lib/token-storage';
import type { UserDTO } from '@/lib/types';

export const BASE = 'http://api.test/api/v1';

export function makeUser(overrides: Partial<UserDTO> = {}): UserDTO {
  return {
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
    ...overrides,
  };
}

export const json = (status: number, body?: unknown) =>
  status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

export const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: code, details, requestId: 'req-1' } });

/** A request as seen by the fake API: method, path below /api/v1, and the parsed JSON body. */
export interface FakeRequest {
  method: string;
  path: string;
  body: unknown;
  authorization: string | undefined;
}

export type Responder = (req: FakeRequest) => Response | Promise<Response>;

export function memoryStorage(initial: string | null): TokenStorage & { value: string | null } {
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

/**
 * Renders `ui` inside a real AuthProvider whose store talks to a fake API. `user` (when given) is
 * returned by /auth/me so the session restores as signed in; other requests go to `respond`.
 */
export function renderWithApi(
  ui: React.ReactElement,
  {
    user,
    respond = () => apiError(404, 'NOT_FOUND'),
  }: { user?: UserDTO; respond?: Responder } = {},
) {
  const storage = memoryStorage(user ? 'test.token.value' : null);
  const requests: FakeRequest[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init = {}) => {
    const url = new URL(String(input));
    const req: FakeRequest = {
      method: init.method ?? 'GET',
      path: `${url.pathname.replace('/api/v1', '')}${url.search}`,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      authorization: (init.headers as Record<string, string> | undefined)?.Authorization,
    };
    if (req.method === 'GET' && req.path === '/auth/me' && user) return json(200, { data: user });
    requests.push(req);
    return respond(req);
  });
  const store = new AuthStore({ baseUrl: BASE, storage, fetchImpl });
  const result = render(<AuthProvider store={store}>{ui}</AuthProvider>);
  return { ...result, store, storage, requests, fetchImpl };
}

/** Waits until the restored session is in place (the provider restores it after mount). */
export async function signedIn(store: AuthStore): Promise<void> {
  await vi.waitFor(() => {
    if (store.getSnapshot().status !== 'authenticated') throw new Error('not signed in yet');
  });
}

export { screen };
