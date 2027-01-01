'use client';

import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { useAuth } from '@/features/auth/auth-context';
import { errorMessage } from '@/lib/error-message';
import { fieldErrors } from '@/lib/field-errors';
import { meetsPasswordPolicy, PASSWORD_POLICY_HINT } from '@/lib/password-policy';
import type { UserDTO } from '@/lib/types';
import { resetEmployeePassword } from './employees-api';

/**
 * Admin sets a temporary password for someone else (FR-EMP-08). Not shown on the admin's own record:
 * the API refuses that (CANNOT_MODIFY_SELF), and admins use Change password instead.
 */
export function ResetPasswordSection({
  employee,
  disabled,
}: {
  employee: UserDTO;
  disabled?: boolean;
}) {
  const { api } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setNotice(null);
    if (!meetsPasswordPolicy(password)) {
      setError(`Use ${PASSWORD_POLICY_HINT}`);
      return;
    }
    setError(undefined);

    const ok = window.confirm(
      `Set a new password for ${employee.fullName}? They will be signed out everywhere and must ` +
        'sign in with the new password.',
    );
    if (!ok) return;

    setSubmitting(true);
    try {
      await resetEmployeePassword(api, employee.id, password);
      setPassword('');
      setNotice({
        tone: 'success',
        text: `Password set. Give it to ${employee.fullName} securely and ask them to change it after signing in.`,
      });
    } catch (err) {
      const byField = fieldErrors(err);
      if (byField.newPassword) setError(byField.newPassword);
      else setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">Reset password</h2>
      <p className="text-sm text-slate-600">
        Sets a temporary password and signs them out of every device.
        {employee.status === 'INACTIVE' && ' They can use it once they are reactivated.'}
      </p>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <form
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-3 sm:flex-row sm:items-start"
      >
        <div className="sm:w-80">
          <TextField
            id="newPassword"
            label="New temporary password"
            type="password"
            autoComplete="new-password"
            required
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error}
            hint={PASSWORD_POLICY_HINT}
            disabled={disabled || submitting}
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          disabled={disabled || submitting}
          className="sm:mt-6"
        >
          {submitting ? 'Setting…' : 'Set password'}
        </Button>
      </form>
    </section>
  );
}
