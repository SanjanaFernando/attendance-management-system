import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChangePasswordForm } from '@/features/auth/ChangePasswordForm';
import { apiError, json, makeUser, renderWithApi, type Responder, signedIn } from './render';

async function setup(respond?: Responder) {
  const r = renderWithApi(<ChangePasswordForm />, { user: makeUser(), respond });
  await signedIn(r.store);
  const fill = (current: string, next: string, confirm = next) => {
    fireEvent.change(screen.getByLabelText(/^Current password/), { target: { value: current } });
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: next } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: confirm },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  };
  return { ...r, fill };
}

const issued = () =>
  json(200, { data: { accessToken: 'new.token.value', tokenType: 'Bearer', expiresIn: 1 } });

describe('<ChangePasswordForm>', () => {
  it('validates on the client without calling the API', async () => {
    const { fill, requests } = await setup();

    fill('', 'short', 'different');

    expect(screen.getByText('Enter your current password.')).toBeTruthy();
    expect(screen.getByText(/^Use 8–72 characters/)).toBeTruthy();
    expect(screen.getByText('The passwords do not match.')).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it('refuses a new password equal to the current one', async () => {
    const { fill, requests } = await setup();
    fill('Same-pass-1', 'Same-pass-1');
    expect(screen.getByText('Choose a password different from your current one.')).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it('changes the password, stores the new token and clears the form', async () => {
    const { fill, requests, storage, store } = await setup(issued);

    fill('Old-pass-1', 'New-pass-22');

    expect(await screen.findByText(/Password changed/)).toBeTruthy();
    expect(requests).toEqual([
      expect.objectContaining({
        method: 'PATCH',
        path: '/auth/me/password',
        body: { currentPassword: 'Old-pass-1', newPassword: 'New-pass-22' },
      }),
    ]);
    expect(storage.value).toBe('new.token.value');
    expect(store.getSnapshot().status).toBe('authenticated');
    expect((screen.getByLabelText(/^New password/) as HTMLInputElement).value).toBe('');
  });

  it('says the current password is wrong and keeps the user signed in', async () => {
    const { fill, store, storage } = await setup(() => apiError(401, 'INVALID_CURRENT_PASSWORD'));

    fill('Wrong-pass-1', 'New-pass-22');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Your current password is incorrect.',
    );
    expect(store.getSnapshot().status).toBe('authenticated');
    expect(storage.value).toBe('test.token.value');
  });

  it('shows API validation errors on the field', async () => {
    const { fill } = await setup(() =>
      apiError(400, 'VALIDATION_ERROR', [
        { path: 'body.newPassword', message: 'must contain at least one digit' },
      ]),
    );
    fill('Old-pass-1', 'New-pass-22');
    expect(await screen.findByText('Must contain at least one digit.')).toBeTruthy();
  });

  it('explains rate limiting', async () => {
    const { fill } = await setup(() => apiError(429, 'RATE_LIMITED'));
    fill('Old-pass-1', 'New-pass-22');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Too many failed/));
  });
});
