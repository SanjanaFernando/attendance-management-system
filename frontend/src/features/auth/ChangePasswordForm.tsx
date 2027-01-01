'use client';

import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/Field';
import { errorMessage } from '@/lib/error-message';
import { fieldErrors } from '@/lib/field-errors';
import { meetsPasswordPolicy, PASSWORD_POLICY_HINT } from '@/lib/password-policy';
import { useAuth } from './auth-context';

interface Values {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const EMPTY: Values = { currentPassword: '', newPassword: '', confirmPassword: '' };

/** Client checks for immediate feedback; the API re-checks everything (API spec §3.4). */
export function validateChangePassword(v: Values): Partial<Record<keyof Values, string>> {
  const errors: Partial<Record<keyof Values, string>> = {};
  if (!v.currentPassword) errors.currentPassword = 'Enter your current password.';
  if (!meetsPasswordPolicy(v.newPassword)) errors.newPassword = `Use ${PASSWORD_POLICY_HINT}`;
  else if (v.newPassword === v.currentPassword) {
    errors.newPassword = 'Choose a password different from your current one.';
  }
  if (v.confirmPassword !== v.newPassword) errors.confirmPassword = 'The passwords do not match.';
  return errors;
}

/**
 * Change own password (FR-AUTH-04, FR-UI-07). On success this tab gets a new token and stays signed
 * in; every other session of the user is signed out.
 *
 * `temporary`: the forced first change of an admin-set password (FR-AUTH-07). The "current" field is
 * labelled as the temporary password, and `onChanged` runs on success (the screen is replaced then).
 */
export function ChangePasswordForm({
  temporary = false,
  onChanged,
}: {
  temporary?: boolean;
  onChanged?: () => void;
} = {}) {
  const { changePassword } = useAuth();
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const clientErrors = validateChangePassword(values);
    setErrors(clientErrors);
    setNotice(null);
    if (Object.keys(clientErrors).length > 0) return;

    setSubmitting(true);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      onChanged?.();
      setNotice({
        tone: 'success',
        text: 'Password changed. You stay signed in here; other devices were signed out.',
      });
    } catch (err) {
      const byField = fieldErrors(err);
      if (Object.keys(byField).length > 0) setErrors(byField);
      else {
        setNotice({
          tone: 'error',
          text: errorMessage(err, {
            INVALID_CURRENT_PASSWORD: temporary
              ? 'The temporary password is incorrect.'
              : 'Your current password is incorrect.',
            RATE_LIMITED: 'Too many failed attempts. Please wait a few minutes and try again.',
          }),
        });
      }
    } finally {
      // Never keep passwords in the form once the attempt is over (successful or not).
      setValues(EMPTY);
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <TextField
        id="currentPassword"
        label={temporary ? 'Temporary password' : 'Current password'}
        type="password"
        autoComplete="current-password"
        required
        maxLength={72}
        value={values.currentPassword}
        onChange={set('currentPassword')}
        error={errors.currentPassword}
        disabled={submitting}
      />
      <TextField
        id="newPassword"
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        maxLength={72}
        value={values.newPassword}
        onChange={set('newPassword')}
        error={errors.newPassword}
        hint={PASSWORD_POLICY_HINT}
        disabled={submitting}
      />
      <TextField
        id="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        required
        maxLength={72}
        value={values.confirmPassword}
        onChange={set('confirmPassword')}
        error={errors.confirmPassword}
        disabled={submitting}
      />
      <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
        {submitting ? 'Changing…' : temporary ? 'Set password and continue' : 'Change password'}
      </Button>
    </form>
  );
}
