import { type ApiClient, createApiClient, isApiError } from '@/lib/api-client';
import type { TokenStorage } from '@/lib/token-storage';
import type { LoginResponse, TokenResponse, UserDTO } from '@/lib/types';

/**
 * - loading: restoring a saved session (also the server-side snapshot, so hydration always agrees)
 * - authenticated / anonymous: known state
 * - unreachable: a saved session exists but the API could not be reached to confirm it
 */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'unreachable';

export interface AuthSnapshot {
  status: AuthStatus;
  user: UserDTO | null;
}

const LOADING: AuthSnapshot = { status: 'loading', user: null };

/**
 * The session, held outside React (sessionStorage is an external system). React subscribes through
 * useSyncExternalStore. The token lives here in memory and is mirrored to storage (ADR-004).
 * Frontend state is UX only: the API enforces every rule.
 */
export class AuthStore {
  private token: string | null = null;
  private snapshot: AuthSnapshot = LOADING;
  private readonly listeners = new Set<() => void>();
  private readonly storage: TokenStorage;

  /** API client that sends the current token. Use it for every call. */
  readonly api: ApiClient;

  constructor(options: { baseUrl: string; storage: TokenStorage; fetchImpl?: typeof fetch }) {
    this.storage = options.storage;
    this.api = createApiClient({
      baseUrl: options.baseUrl,
      getToken: () => this.token,
      // The token was rejected (expired, revoked by a password change, or the user was deactivated).
      onUnauthorized: () => this.logout(),
      fetchImpl: options.fetchImpl,
    });
  }

  // --- useSyncExternalStore contract (arrow functions keep `this` when passed around) ----------------
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): AuthSnapshot => this.snapshot;
  getServerSnapshot = (): AuthSnapshot => LOADING;

  private set(next: AuthSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  /** Restores a saved session and confirms it with /auth/me. Call once after mount. */
  async restore(): Promise<void> {
    const saved = this.storage.read();
    if (!saved) {
      this.set({ status: 'anonymous', user: null });
      return;
    }
    this.token = saved;
    if (this.snapshot.status !== 'loading') this.set(LOADING);
    try {
      const { data } = await this.api.get<UserDTO>('/auth/me');
      this.set({ status: 'authenticated', user: data });
    } catch (err) {
      if (isApiError(err) && err.status === 401) return; // onUnauthorized already logged out
      // Keep the token: the API may just be down. The shell offers a retry.
      this.set({ status: 'unreachable', user: null });
    }
  }

  async login(email: string, password: string): Promise<UserDTO> {
    const { data } = await this.api.post<LoginResponse>('/auth/login', {
      body: { email, password },
    });
    this.token = data.accessToken;
    this.storage.write(data.accessToken);
    this.set({ status: 'authenticated', user: data.user });
    return data.user;
  }

  /**
   * PATCH /auth/me/password. The API revokes every older token, including the current one, and returns
   * a new one, which replaces the stored token so this tab stays signed in. Other tabs and devices are
   * signed out on their next request (FR-AUTH-04). The API also clears mustChangePassword, so a user who
   * was replacing a temporary password now gets the full app (FR-AUTH-07).
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const { data } = await this.api.patch<TokenResponse>('/auth/me/password', {
      body: { currentPassword, newPassword },
    });
    this.token = data.accessToken;
    this.storage.write(data.accessToken);
    const { user } = this.snapshot;
    if (user?.mustChangePassword) {
      this.set({ status: 'authenticated', user: { ...user, mustChangePassword: false } });
    }
  }

  logout(): void {
    this.token = null;
    this.storage.clear();
    this.set({ status: 'anonymous', user: null });
  }
}
