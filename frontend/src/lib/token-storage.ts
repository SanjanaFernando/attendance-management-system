/** Where the access token is persisted between reloads. Injectable so the auth store can be tested. */
export interface TokenStorage {
  read(): string | null;
  write(token: string): void;
  clear(): void;
}

const KEY = 'lesstaxi.accessToken';

/**
 * sessionStorage: the token survives a reload but not closing the tab (ADR-004).
 * Storage can be unavailable (private modes, blocked storage, or the server during prerendering), so every
 * access is guarded: the app then still works, the user just has to log in again after a reload.
 */
export const sessionTokenStorage: TokenStorage = {
  read() {
    try {
      return window.sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  write(token) {
    try {
      window.sessionStorage.setItem(KEY, token);
    } catch {
      // Not persisted; the in-memory token still works for this page load.
    }
  },
  clear() {
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      // Nothing to clear.
    }
  },
};
