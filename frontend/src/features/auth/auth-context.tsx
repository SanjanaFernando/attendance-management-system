'use client';

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ApiClient } from '@/lib/api-client';
import { API_URL } from '@/lib/config';
import { sessionTokenStorage } from '@/lib/token-storage';
import type { UserDTO } from '@/lib/types';
import { type AuthStatus, AuthStore } from './auth-store';

export type { AuthStatus } from './auth-store';

interface AuthContextValue {
  status: AuthStatus;
  user: UserDTO | null;
  /** API client that sends the current token. Use it for every authenticated call. */
  api: ApiClient;
  login: (email: string, password: string) => Promise<UserDTO>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => void;
  /** Retry restoring the session after `unreachable`. */
  retry: () => void;
}

const AuthContext = createContext<AuthStore | null>(null);

/**
 * Provides the session to the whole app (architecture §5.1). `store` is for component tests, which
 * inject a store with a fake fetch; the app always lets the provider create its own.
 */
export function AuthProvider({
  children,
  store: injected,
}: {
  children: React.ReactNode;
  store?: AuthStore;
}) {
  // One store per mounted app (never a module singleton, so nothing leaks between server renders).
  const [store] = useState(
    () => injected ?? new AuthStore({ baseUrl: API_URL, storage: sessionTokenStorage }),
  );

  useEffect(() => {
    // sessionStorage only exists in the browser, so restoring must happen after mount.
    void store.restore();
  }, [store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const store = useContext(AuthContext);
  if (!store) throw new Error('useAuth() must be used inside <AuthProvider>');

  const { status, user } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );

  return {
    status,
    user,
    api: store.api,
    login: (email, password) => store.login(email, password),
    changePassword: (currentPassword, newPassword) =>
      store.changePassword(currentPassword, newPassword),
    logout: () => store.logout(),
    retry: () => void store.restore(),
  };
}
