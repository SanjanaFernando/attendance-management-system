import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireRole } from '@/features/auth/RequireRole';
import { makeUser, renderWithApi, signedIn } from './render';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => replace.mockReset());

const page = (
  <RequireRole role="ADMIN">
    <p>Secret admin page</p>
  </RequireRole>
);

describe('<RequireRole>', () => {
  it('redirects an employee away from an admin page to their dashboard, without rendering it', async () => {
    const { store } = renderWithApi(page, { user: makeUser({ role: 'EMPLOYEE' }) });
    await signedIn(store);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByText('Secret admin page')).toBeNull();
    expect(screen.getByText(/This page is for administrators/)).toBeTruthy();
  });

  it('renders the page for an admin and does not redirect', async () => {
    const { store } = renderWithApi(page, { user: makeUser({ role: 'ADMIN' }) });
    await signedIn(store);

    expect(await screen.findByText('Secret admin page')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('renders nothing protected before the session is known', () => {
    renderWithApi(page);
    expect(screen.queryByText('Secret admin page')).toBeNull();
  });
});
