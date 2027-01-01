import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Testing Library only auto-cleans when test globals are enabled; this project imports them explicitly.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
