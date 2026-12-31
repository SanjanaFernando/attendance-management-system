'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { useAuth } from '@/features/auth/auth-context';
import {
  EMPTY_FORM,
  type EmployeeFormValues,
  toCreateInput,
  validateEmployeeForm,
} from '@/features/employees/employee-form';
import { EmployeeFields } from '@/features/employees/EmployeeFields';
import { createEmployee } from '@/features/employees/employees-api';
import { errorMessage } from '@/lib/error-message';
import { fieldErrors } from '@/lib/field-errors';

/** Create an employee (FR-EMP-01). */
export default function NewEmployeePage() {
  const { api } = useAuth();
  const router = useRouter();
  const [values, setValues] = useState<EmployeeFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const clientErrors = validateEmployeeForm(values, 'create');
    setErrors(clientErrors);
    setFormError(null);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const created = await createEmployee(api, toCreateInput(values));
      // With cacheComponents, Next keeps this route's state alive after navigating away, so reset the
      // form (including the initial password) rather than relying on an unmount.
      setValues(EMPTY_FORM);
      setErrors({});
      setSaving(false);
      router.push(`/admin/employees/${created.id}`);
    } catch (err) {
      const byField = fieldErrors(err);
      setErrors(byField);
      setFormError(Object.keys(byField).length > 0 ? null : errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin/employees" className="text-sm text-slate-500 hover:text-slate-700">
          ← Employees
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">New employee</h1>
      </header>

      <form
        onSubmit={submit}
        noValidate
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <EmployeeFields
          values={values}
          errors={errors}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          mode="create"
          disabled={saving}
        />
        {formError && <Alert tone="error">{formError}</Alert>}
        <div className="flex gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? 'Creating…' : 'Create employee'}
          </Button>
          <Link
            href="/admin/employees"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
