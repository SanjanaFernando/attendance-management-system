'use client';

import { UserCheck, UserX } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useConfirmDialog } from '@/components/app/ConfirmationDialog';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { LoadingState } from '@/components/app/LoadingState';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
      <div className="space-y-6">
        <PageHeader back={BACK} title="Employee" />
        <Alert tone="error">
          {errorMessage(employee.error, {
            NOT_FOUND: 'This employee does not exist.',
            VALIDATION_ERROR: 'This employee does not exist.',
          })}
        </Alert>
      </div>
    );
  }
  if (!employee.data) return <EmployeeDetailSkeleton />;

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

const BACK = { href: '/admin/employees', label: 'Employees' };

/** Also the Suspense fallback of the route while its params resolve. */
export function EmployeeDetailSkeleton() {
  return (
    <LoadingState className="space-y-6">
      <Skeleton className="h-4 w-24" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-12 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-96 rounded-xl lg:col-span-2" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </LoadingState>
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
  const [confirm, confirmDialog] = useConfirmDialog();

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
      toast.success('Changes saved');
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
    const ok = await confirm({
      title: `Deactivate ${employee.fullName}?`,
      description:
        'They will be signed out immediately and cannot sign in again. Their attendance history is kept. An open session will be closed now.',
      confirmLabel: 'Deactivate',
      destructive: true,
    });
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
    const ok = await confirm({
      title: `Reactivate ${employee.fullName}?`,
      description: 'They will be able to sign in again with their current password.',
      confirmLabel: 'Reactivate',
    });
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
      <PageHeader
        back={BACK}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <InitialsAvatar name={employee.fullName} size="lg" />
            <span>{employee.fullName}</span>
            <span className="flex items-center gap-2">
              <UserStatusBadge status={employee.status} />
              <RoleBadge role={employee.role} />
            </span>
          </span>
        }
        description={
          <>
            <span className="font-mono">{employee.employeeCode}</span>
            {employee.designation && ` · ${employee.designation}`}
            {employee.lastLoginAt &&
              ` · last signed in ${formatWorkDate(employee.lastLoginAt.slice(0, 10))}`}
            {employee.deactivatedAt &&
              ` · deactivated ${formatWorkDate(employee.deactivatedAt.slice(0, 10))}`}
          </>
        }
      />

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {deactivation && inactive && (
        <Alert tone="success">
          {employee.fullName} was deactivated and signed out.
          {deactivation.closedSession
            ? ` Their open session (since ${formatTime(deactivation.closedSession.checkInAt, APP_TIMEZONE)}) was closed after ${formatDuration(deactivation.closedSession.durationSeconds ?? 0)}.`
            : ' They had no open session.'}
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <form onSubmit={save} noValidate className="min-w-0 lg:col-span-2">
          <Card className="gap-0 py-0">
            <div className="border-b px-5 py-4 sm:px-6">
              <h2 className="text-base font-semibold text-foreground">Details</h2>
              <p className="text-sm text-muted-foreground">Only changed fields are saved.</p>
            </div>
            <div className="p-5 sm:p-6">
              <EmployeeFields
                values={values}
                errors={errors}
                onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
                mode="edit"
                disabled={saving}
                roleLocked={isSelf ? 'You cannot change your own role.' : undefined}
              />
            </div>
            <div className="flex justify-end border-t bg-muted/30 px-5 py-4 sm:px-6">
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </Card>
        </form>

        <div className="min-w-0 space-y-6">
          {!isSelf && <ResetPasswordSection employee={employee} disabled={saving} />}

          {inactive ? (
            <Card className="gap-3 p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <UserCheck aria-hidden="true" className="size-4 text-success-text" />
                Reactivate
              </h2>
              <p className="text-sm text-muted-foreground">
                This employee is inactive: they cannot sign in, and their history is kept.
                Reactivating lets them sign in again with their current password. Reset it first if
                they have forgotten it.
              </p>
              <Button variant="success" onClick={reactivate} disabled={saving} className="w-fit">
                Reactivate employee
              </Button>
            </Card>
          ) : (
            <Card className="gap-3 border-destructive/25 p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <UserX aria-hidden="true" className="size-4 text-destructive-text" />
                Deactivate
              </h2>
              {isSelf ? (
                <p className="text-sm text-muted-foreground">
                  You cannot deactivate your own account.
                </p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Signs them out immediately and blocks sign-in. Their attendance history is kept,
                    and any open session is closed now.
                  </p>
                  <Button
                    variant="destructive"
                    onClick={deactivate}
                    disabled={saving}
                    className="w-fit"
                  >
                    Deactivate employee
                  </Button>
                </>
              )}
            </Card>
          )}
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
