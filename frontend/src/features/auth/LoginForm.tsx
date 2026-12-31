'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { homeFor, safeNextPath } from '@/lib/navigation';
import { useAuth } from './auth-context';
import { loginErrorMessage } from './login-error-message';

export function LoginForm() {
  const { login, status } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Stay busy while signed in, until the redirect away from /login happens. With cacheComponents,
  // Next keeps this route's state alive (hidden) after navigating away, so the form must not rely on
  // being unmounted: after logout it is shown again with whatever state it had.
  const busy = submitting || status === 'authenticated';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSubmitting(true);
    setError(null);
    try {
      const user = await login(email.trim(), password);
      // Read ?next= at submit time instead of useSearchParams(), which would need a Suspense boundary
      // on this prerendered route.
      const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
      router.replace(next ?? homeFor(user.role));
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      // Never keep the password in the (possibly preserved) form once the attempt is over.
      setPassword('');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium text-slate-700">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 shadow-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-medium text-slate-700">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={72}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 shadow-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
