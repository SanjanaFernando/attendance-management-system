'use client';

import { LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
      await login(email.trim(), password);
      // Read ?next= at submit time instead of useSearchParams(), which would need a Suspense boundary
      // on this prerendered route.
      const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
      router.replace(next ?? homeFor());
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
      <div className="grid gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-10"
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={72}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-10"
        />
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Button type="submit" size="lg" disabled={busy} className="w-full">
        {busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
