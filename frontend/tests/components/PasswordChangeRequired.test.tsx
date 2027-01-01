import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/features/auth/AppShell';
import { apiError, json, makeUser, renderWithApi, signedIn } from './render';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/dashboard',
}));

beforeEach(() => replace.mockReset());

const app = (
  <AppShell>
    <p>Dashboard content</p>
  </AppShell>
);

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('<AppShell> with a temporary password (FR-AUTH-07)', () => {
  it('shows only the set-new-password screen, not the app', async () => {
    const { store } = renderWithApi(app, { user: makeUser({ mustChangePassword: true }) });
    await signedIn(store);

    expect(await screen.findByRole('heading', { name: 'Set your new password' })).toBeTruthy();
    expect(screen.queryByText('Dashboard content')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByLabelText(/Temporary password/)).toBeTruthy();
  });

  it('shows the app once the password is changed', async () => {
    const { store, requests } = renderWithApi(app, {
      user: makeUser({ mustChangePassword: true }),
      respond: (req) =>
        req.method === 'PATCH' && req.path === '/auth/me/password'
          ? json(200, {
              data: { accessToken: 'new.token.value', tokenType: 'Bearer', expiresIn: 1 },
            })
          : apiError(404, 'NOT_FOUND'),
    });
    await signedIn(store);

    fill(/Temporary password/, 'Temp-pass-42');
    fill(/^New password/, 'Mine-pass-77');
    fill(/Confirm new password/, 'Mine-pass-77');
    fireEvent.click(screen.getByRole('button', { name: 'Set password and continue' }));

    expect(await screen.findByText('Dashboard content')).toBeTruthy();
    expect(requests.at(-1)?.body).toEqual({
      currentPassword: 'Temp-pass-42',
      newPassword: 'Mine-pass-77',
    });
  });

  it('keeps the screen when the temporary password is wrong', async () => {
    const { store } = renderWithApi(app, {
      user: makeUser({ mustChangePassword: true }),
      respond: () => apiError(401, 'INVALID_CURRENT_PASSWORD'),
    });
    await signedIn(store);

    fill(/Temporary password/, 'Wrong-pass-1');
    fill(/^New password/, 'Mine-pass-77');
    fill(/Confirm new password/, 'Mine-pass-77');
    fireEvent.click(screen.getByRole('button', { name: 'Set password and continue' }));

    expect(await screen.findByText('The temporary password is incorrect.')).toBeTruthy();
    expect(screen.queryByText('Dashboard content')).toBeNull();
  });

  it('lets the user sign out instead', async () => {
    const { store } = renderWithApi(app, { user: makeUser({ mustChangePassword: true }) });
    await signedIn(store);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(store.getSnapshot().status).toBe('anonymous'));
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('shows the app directly for a user without the flag', async () => {
    const { store } = renderWithApi(app, { user: makeUser() });
    await signedIn(store);
    expect(await screen.findByText('Dashboard content')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Set your new password' })).toBeNull();
  });
});
