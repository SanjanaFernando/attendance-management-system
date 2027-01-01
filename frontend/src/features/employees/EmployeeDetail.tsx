'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { useAuth } from '@/features/auth/auth-context';
import { APP_TIMEZONE } from '@/lib/config';
import { errorMessage } from '@/lib/error-message';
import { fieldErrors } from '@/lib/field-errors';
import { formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import type { UserDTO } from '@/lib/types';
import { useApiResource } from '@/lib/use-api-resource';
import { RoleBadge, UserStatusBadge } from './badges';
import {
  type EmployeeFormValues,
  formFromEmployee,
  toUpdateInput,
  validateEmployeeForm,
} from './employee-form';
import { EmployeeFields } from './EmployeeFields';
import {
  type DeactivationResult,
  deactivateEmployee,
  getEmployee,
  reactivateEmployee,
  updateEmployee,
} from './employees-api';
import { ResetPasswordSection } from './ResetPasswordSection';

type Notice = { tone: 'success' | 'error' | 'info'; text: string } | null;

/** View and edit one employee, deactivate or reactivate them, reset their password (FR-EMP-04–08). */
export function EmployeeDetail({ id }: { id: string }) {
  const { api } = useAuth();
  const employee = useApiResource(`employee:${id}`, (signal) => getEmployee(api, id, signal));
  // Kept here, not in the editor: the editor re-mounts after each save and would lose them.
  const [notice, setNotice] = useState<Notice>(null);
  const [deactivation, setDeactivation] = useState<DeactivationResult | null>(null);

  if (employee.error !== undefined && !employee.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Alert tone="error">
          {errorMessage(employee.error, {
            NOT_FOUND: 'This employee does not exist.',
            VALIDATION_ERROR: 'This employee does not exist.',
          })}
        </Alert>
      </div>
    );
  }
  if (!employee.data) return <p className="py-6 text-sm text-slate-400">Loading…</p>;

  // Re-mount the editor when the stored record changes, so the form always starts from saved values.
  return (
    <EmployeeEditor
      key={employee.data.updatedAt}
      employee={employee.data}
      onSaved={employee.reload}
      notice={notice}
      onNotice={setNotice}
      deactivation={deactivation}
      onDeactivated={setDeactivation}
    />
  );
}

function BackLink() {
  return (
    <Link href="/admin/employees" className="text-sm text-slate-500 hover:text-slate-700">
      ← Employees
    </Link>
  );
}

function EmployeeEditor({
  employee,
  onSaved,
  notice,
  onNotice: setNotice,
  deactivation,
  onDeactivated: setDeactivation,
}: {
  employee: UserDTO;
  onSaved: () => void;
  notice: Notice;
  onNotice: (notice: Notice) => void;
  deactivation: DeactivationResult | null;
  onDeactivated: (result: DeactivationResult) => void;
}) {
  const { api, user } = useAuth();
  const isSelf = user?.id === employee.id;

  const [values, setValues] = useState<EmployeeFormValues>(() => formFromEmployee(employee));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const clientErrors = validateEmployeeForm(values, 'edit');
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    const changes = toUpdateInput(employee, values);
    if (Object.keys(changes).length === 0) {
      setNotice({ tone: 'info', text: 'Nothing to save: no fields were changed.' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      await updateEmployee(api, employee.id, changes);
      setNotice({ tone: 'success', text: 'Changes saved.' });
      onSaved();
    } catch (err) {
      const byField = fieldErrors(err);
      setErrors(byField);
      if (Object.keys(byField).length === 0) {
        setNotice({
          tone: 'error',
          text: errorMessage(err, {
            CANNOT_MODIFY_SELF: 'You cannot remove your own admin role.',
            LAST_ADMIN: 'At least one active admin must remain.',
          }),
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function deactivate() {
    if (saving || isSelf) return;
    const ok = window.confirm(
      `Deactivate ${employee.fullName}? They will be signed out immediately and cannot sign in again. ` +
        'Their attendance history is kept. An open session will be closed now.',
    );
    if (!ok) return;

    setSaving(true);
    setNotice(null);
    try {
      setDeactivation(await deactivateEmployee(api, employee.id));
      onSaved();
    } catch (err) {
      setNotice({
        tone: 'error',
        text: errorMessage(err, {
          ALREADY_INACTIVE: 'This employee is already inactive.',
          CANNOT_MODIFY_SELF: 'You cannot deactivate your own account.',
          LAST_ADMIN: 'At least one active admin must remain.',
        }),
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function reactivate() {
    if (saving) return;
    const ok = window.confirm(
      `Reactivate ${employee.fullName}? They will be able to sign in again with their password.`,
    );
    if (!ok) return;

    setSaving(true);
    setNotice(null);
    try {
      await reactivateEmployee(api, employee.id);
      setNotice({ tone: 'success', text: `${employee.fullName} was reactivated and can sign in.` });
    } catch (err) {
      setNotice({
        tone: 'error',
        text: errorMessage(err, { ALREADY_ACTIVE: 'This employee is already active.' }),
      });
    } finally {
      setSaving(false);
      onSaved();
    }
  }

  const inactive = employee.status === 'INACTIVE';

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <BackLink />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">{employee.fullName}</h1>
          <UserStatusBadge status={employee.status} />
          <RoleBadge role={employee.role} />
        </div>
        <p className="text-sm text-slate-500">
          <span className="font-mono">{employee.employeeCode}</span>
          {employee.lastLoginAt &&
            ` · last signed in ${formatWorkDate(employee.lastLoginAt.slice(0, 10))}`}
          {employee.deactivatedAt &&
            ` · deactivated ${formatWorkDate(employee.deactivatedAt.slice(0, 10))}`}
        </p>
      </header>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {deactivation && inactive && (
        <Alert tone="success">
          {employee.fullName} was deactivated and signed out.
          {deactivation.closedSession
            ? ` Their open session (since ${formatTime(deactivation.closedSession.checkInAt, APP_TIMEZONE)}) was closed after ${formatDuration(deactivation.closedSession.durationSeconds ?? 0)}.`
            : ' They had no open session.'}
        </Alert>
      )}

      <form
        onSubmit={save}
        noValidate
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-base font-semibold text-slate-900">Details</h2>
        <EmployeeFields
          values={values}
          errors={errors}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          mode="edit"
          disabled={saving}
          roleLocked={isSelf ? 'You cannot change your own role.' : undefined}
        />
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </form>

      {!isSelf && <ResetPasswordSection employee={employee} disabled={saving} />}

      {inactive ? (
        <section className="space-y-3 rounded-xl border border-emerald-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Reactivate</h2>
          <p className="text-sm text-slate-600">
            This employee is inactive: they cannot sign in, and their history is kept. Reactivating
            lets them sign in again with their current password. Reset it first if they have
            forgotten it.
          </p>
          <Button variant="success" onClick={reactivate} disabled={saving}>
            Reactivate employee
          </Button>
        </section>
      ) : (
        <section className="space-y-3 rounded-xl border border-red-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Deactivate</h2>
          {isSelf ? (
            <p className="text-sm text-slate-600">You cannot deactivate your own account.</p>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                Signs them out immediately and blocks sign-in. Their attendance history is kept, and
                any open session is closed now.
              </p>
              <Button variant="danger" onClick={deactivate} disabled={saving}>
                Deactivate employee
              </Button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
