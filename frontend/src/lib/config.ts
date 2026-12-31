/**
 * Base URL of the Express API. NEXT_PUBLIC_ variables are inlined into the browser bundle at build
 * time, so these must never hold secrets.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/**
 * Company timezone used to display times. Must match the backend's APP_TIMEZONE so displayed times
 * line up with the work dates the server computes (ADR-006), wherever the browser is.
 */
export const APP_TIMEZONE = process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Kolkata';
