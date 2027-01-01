import { expect, test } from '@playwright/test';

// Seeded by backend/scripts/e2e-server.ts into a throwaway in-memory database.
const EMPLOYEE = { email: 'e2e.employee@lesstaxi.test', password: 'E2e-passw0rd' };

async function login(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a wrong password shows an error and stays on the login page', async ({ page }) => {
  await login(page, EMPLOYEE.email, 'Wrong-passw0rd');

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('employee logs in, checks in and checks out (T28)', async ({ page }) => {
  await login(page, EMPLOYEE.email, EMPLOYEE.password);

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText('Not checked in')).toBeVisible();

  await page.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByText('Checked in', { exact: true })).toBeVisible();
  const checkOut = page.getByRole('button', { name: 'Check out' });
  await expect(checkOut).toBeEnabled();

  await checkOut.click();
  await expect(page.getByText('Not checked in')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check in' })).toBeVisible();

  // The closed session is counted for today, and survives a reload (it came from the server).
  await page.reload();
  const sessionsToday = page.locator('dt', { hasText: 'Sessions today' }).locator('+ dd');
  await expect(sessionsToday).toHaveText('1');
});
