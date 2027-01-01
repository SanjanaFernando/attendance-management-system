import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke test (T28). Starts its own stack on separate ports so it never touches a running
 * dev setup or a real database:
 * - API on :4100 backed by a throwaway in-memory MongoDB (backend/scripts/e2e-server.ts)
 * - a production build of the frontend on :3100, built into .next-e2e (not .next)
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
const WEB_URL = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 30_000,
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run e2e:server -w backend',
      cwd: '..',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: WEB_URL },
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'pipe',
    },
    {
      command: `npx next build && npx next start --port ${WEB_PORT}`,
      url: WEB_URL,
      env: {
        NEXT_DIST_DIR: '.next-e2e',
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}/api/v1`,
        NEXT_PUBLIC_APP_TIMEZONE: 'Asia/Kolkata',
      },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
