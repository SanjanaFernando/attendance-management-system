'use client';

import { useEffect, useEffectEvent } from 'react';

/** How often visible pages re-check server state that other people can change. */
export const AUTO_REFRESH_MS = 60_000;

/**
 * Calls `refresh` every `intervalMs` while the tab is visible, and right away when the tab becomes
 * visible again. For state that can change elsewhere, such as an admin force-closing the employee's
 * session from another browser. Hidden tabs make no requests.
 */
export function useAutoRefresh(refresh: () => void, intervalMs: number = AUTO_REFRESH_MS): void {
  const onRefresh = useEffectEvent(refresh);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (!timer) timer = setInterval(() => onRefresh(), intervalMs);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        onRefresh();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs]);
}
