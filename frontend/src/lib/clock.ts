'use client';

import { useSyncExternalStore } from 'react';

/**
 * A shared clock that ticks once per second while anything is subscribed, for live timers.
 * Reading the time through a store (instead of Date.now() during render) keeps rendering pure and lets
 * every timer on the page tick together.
 */
let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const l of listeners) l();
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

const getSnapshot = () => now;
/** No live time on the server; timers only render for signed-in users after hydration anyway. */
const getServerSnapshot = () => 0;

/** Current time in ms, updated every second. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
