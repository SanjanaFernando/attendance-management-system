import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResetPasswordSection } from '@/features/employees/ResetPasswordSection';
import { apiError, json, makeUser, renderWithApi, type Responder, signedIn } from './render';

const employee = makeUser({ id: 'e1', fullName: 'Ravi Kumar' });

async function setup(respond?: Responder) {
  const r = renderWithApi(<ResetPasswordSection employee={employee} />, {
    user: makeUser({ role: 'ADMIN' }),
    respond,
  });
  await signedIn(r.store);
  const submit = (password: string) => {
    fireEvent.change(screen.getByLabelText(/^New temporary password/), {
      target: { value: password },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
  };
  /** Answers the confirmation dialog that replaced window.confirm (ADR-009). */
  const confirm = async (button: 'Set password' | 'Cancel' = 'Set password') => {
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: button }));
  };
  return { ...r, submit, confirm };
}

describe('<ResetPasswordSection>', () => {
  it('rejects a password that breaks the policy without calling the API', async () => {
    const { submit, requests } = await setup();
    submit('weak');
    expect(screen.getByText(/^Use 8–72 characters/)).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it('sets the password (204) and clears the field', async () => {
    const { submit, confirm, requests } = await setup(() => json(204));

    submit('Temp-pass-456');
    await confirm();

    expect(await screen.findByText(/Password set\. Give it to Ravi Kumar/)).toBeTruthy();
    expect(requests).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/employees/e1/reset-password',
        body: { newPassword: 'Temp-pass-456' },
      }),
    ]);
    expect((screen.getByLabelText(/^New temporary password/) as HTMLInputElement).value).toBe('');
  });

  it('sends nothing when the confirmation is cancelled, and keeps the typed password', async () => {
    const { submit, confirm, requests } = await setup(() => json(204));
    submit('Temp-pass-456');
    await confirm('Cancel');
    expect(requests).toHaveLength(0);
    expect((screen.getByLabelText(/^New temporary password/) as HTMLInputElement).value).toBe(
      'Temp-pass-456',
    );
  });

  it('shows API errors', async () => {
    const { submit, confirm } = await setup(() => apiError(404, 'NOT_FOUND'));
    submit('Temp-pass-456');
    await confirm();
    expect((await screen.findByRole('alert')).textContent).toBe('That item no longer exists.');
  });
});
