import 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Connection string of the in-memory replica set started in tests/global-setup.ts. */
    mongoUri: string;
  }
}
