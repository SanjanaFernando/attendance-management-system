'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
      toast.success(`${created.fullName} was added`, {
        description:
          'Share the temporary password securely. They must change it when they first sign in.',
      });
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
      <PageHeader
        back={{ href: '/admin/employees', label: 'Employees' }}
        title="New employee"
        description="Creates an account the employee can sign in with straight away."
      />

      <form onSubmit={submit} noValidate>
        <Card className="gap-0 py-0">
          <div className="p-5 sm:p-6">
            <EmployeeFields
              values={values}
              errors={errors}
              onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
              mode="create"
              disabled={saving}
            />
          </div>
          {formError && (
            <div className="px-5 pb-5 sm:px-6">
              <Alert tone="error">{formError}</Alert>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-3 border-t bg-muted/30 px-5 py-4 sm:px-6">
            <Button asChild variant="outline">
              <Link href="/admin/employees">Cancel</Link>
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating…' : 'Create employee'}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
