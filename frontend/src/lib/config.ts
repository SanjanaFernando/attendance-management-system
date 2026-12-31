/**
 * Base URL of the Express API. NEXT_PUBLIC_ variables are inlined into the browser bundle at build
 * time, so this must never hold a secret.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
