'use client';

import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export interface ApiResource<T> {
  /** Latest successful result. Kept while a reload or a new key is loading (no flicker). */
  data: T | undefined;
  /** Error of the latest finished request, if it failed. */
  error: unknown;
  /** True until the request for the current key (and reload count) has finished. */
  loading: boolean;
  /** Fetch again with the same key, e.g. after a mutation. */
  reload: () => void;
}

/**
 * For filter forms: applies `next` as the new query, or reloads when it equals the current one.
 * Without this, submitting unchanged filters keeps the same resource key and nothing is fetched,
 * so the button appears to do nothing.
 */
export function applyQuery<Q>(
  current: Q,
  next: Q,
  setQuery: (query: Q) => void,
  reload: () => void,
): void {
  if (JSON.stringify(current) === JSON.stringify(next)) reload();
  else setQuery(next);
}

interface Settled<T> {
  requestKey: string;
  data?: T;
  error?: unknown;
}

/**
 * Loads data for `key` and reloads whenever `key` changes. Pass `null` to wait (nothing is fetched).
 * `loading` is derived from whether the latest settled request matches the current key, so no state is
 * set synchronously inside the effect. Stale requests are aborted, so a slow old response can never
 * overwrite a newer one.
 */
export function useApiResource<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
): ApiResource<T> {
  const [version, setVersion] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [lastData, setLastData] = useState<T | undefined>(undefined);

  const requestKey = key === null ? null : `${key}#${version}`;
  const run = useEffectEvent((signal: AbortSignal) => load(signal));

  useEffect(() => {
    if (requestKey === null) return;
    const controller = new AbortController();
    run(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setSettled({ requestKey, data });
        setLastData(data);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setSettled({ requestKey, error });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = settled?.requestKey === requestKey ? settled : null;

  return {
    data: lastData,
    error: current?.error,
    loading: requestKey !== null && current === null,
    reload,
  };
}
