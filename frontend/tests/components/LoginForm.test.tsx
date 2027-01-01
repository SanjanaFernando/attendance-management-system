import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/features/auth/LoginForm';
import { apiError, json, makeUser, renderWithApi, type Responder } from './render';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => {
  replace.mockReset();
  window.history.replaceState(null, '', '/login');
});

function setup(respond: Responder) {
  const r = renderWithApi(<LoginForm />, { respond });
  const email = screen.getByLabelText('Email') as HTMLInputElement;
  const password = screen.getByLabelText('Password') as HTMLInputElement;
  const submit = (e = ' asha@lesstaxi.test ', p = 'S3cure-pass!') => {
    fireEvent.change(email, { target: { value: e } });
    fireEvent.change(password, { target: { value: p } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  };
  return { ...r, email, password, submit };
}

const loggedIn = (role: 'ADMIN' | 'EMPLOYEE' = 'EMPLOYEE') =>
  json(200, {
    data: { accessToken: 'a.b.c', tokenType: 'Bearer', expiresIn: 1, user: makeUser({ role }) },
  });

describe('<LoginForm>', () => {
  it('shows the generic message on 401, without saying whether the email exists, and clears the password', async () => {
    const { submit, password } = setup(() => apiError(401, 'INVALID_CREDENTIALS'));
    submit();

    expect((await screen.findByRole('alert')).textContent).toBe('Incorrect email or password.');
    expect(password.value).toBe('');
  });

  it('lets the browser block an invalid email or empty password before any request is sent', () => {
    const { submit, requests, email } = setup(() => loggedIn());
    submit('not-an-email');
    expect(email.validity.typeMismatch).toBe(true);
    submit('asha@lesstaxi.test', '');
    expect(requests).toHaveLength(0);
  });

  it('shows the validation message when the API rejects the input (400)', async () => {
    const { submit } = setup(() => apiError(400, 'VALIDATION_ERROR'));
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Please enter a valid email address and your password.',
    );
  });

  it('shows how long to wait when rate limited', async () => {
    const { submit } = setup(
      () =>
        new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'x' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '120' },
        }),
    );
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many attempts. Please try again in 2 minutes.',
    );
  });

  it('sends the trimmed email and redirects to the role’s home page', async () => {
    const { submit, requests } = setup(() => loggedIn('ADMIN'));
    submit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/auth/login',
      body: { email: 'asha@lesstaxi.test', password: 'S3cure-pass!' },
    });
  });

  it('honours a safe ?next= path', async () => {
    window.history.replaceState(null, '', '/login?next=%2Fattendance');
    setup(() => loggedIn()).submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/attendance'));
  });

  it('ignores an external ?next= (open redirect guard)', async () => {
    window.history.replaceState(null, '', '/login?next=https%3A%2F%2Fevil.example');
    setup(() => loggedIn()).submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('disables the button while signing in', async () => {
    let release!: (r: Response) => void;
    const { submit, requests } = setup(() => new Promise((resolve) => (release = resolve)));
    submit();

    const busy = await screen.findByRole('button', { name: 'Signing in…' });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(busy);
    release(apiError(401, 'INVALID_CREDENTIALS'));
    await screen.findByRole('alert');
    expect(requests).toHaveLength(1);
  });
});
