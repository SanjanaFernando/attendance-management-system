'use client';

import { SelectField, TextField } from '@/components/Field';
import type { Role } from '@/lib/types';
import type { EmployeeFormValues } from './employee-form';
import { TemporaryPasswordField } from './TemporaryPasswordField';

/** The shared inputs of the create and edit forms. */
export function EmployeeFields({
  values,
  errors,
  onChange,
  mode,
  disabled,
  roleLocked,
}: {
  values: EmployeeFormValues;
  errors: Record<string, string>;
  onChange: (patch: Partial<EmployeeFormValues>) => void;
  mode: 'create' | 'edit';
  disabled?: boolean;
  /** e.g. an admin editing themselves: the API refuses self-demotion. */
  roleLocked?: string;
}) {
  return (
    <div className="@container divide-y">
      <FormSection
        title="Identity & sign-in"
        description="How the employee is identified and signs in."
      >
        <TextField
          id="employeeCode"
          label="Employee code"
          required={mode === 'create'}
          value={values.employeeCode}
          onChange={(e) => onChange({ employeeCode: e.target.value })}
          error={errors.employeeCode}
          hint={mode === 'create' ? 'e.g. LT-0042. Cannot be changed later.' : 'Cannot be changed.'}
          disabled={disabled || mode === 'edit'}
          autoComplete="off"
        />
        <TextField
          id="fullName"
          label="Full name"
          required
          value={values.fullName}
          onChange={(e) => onChange({ fullName: e.target.value })}
          error={errors.fullName}
          disabled={disabled}
          autoComplete="off"
        />
        <TextField
          id="email"
          label="Work email"
          type="email"
          required
          value={values.email}
          onChange={(e) => onChange({ email: e.target.value })}
          error={errors.email}
          disabled={disabled}
          autoComplete="off"
        />
        {mode === 'create' && (
          <TemporaryPasswordField
            id="password"
            label="Temporary password"
            required
            value={values.password}
            onChange={(password) => onChange({ password })}
            error={errors.password}
            hint="Generate one or type 8–72 characters with a letter and a digit. Share it securely: they must change it when they first sign in."
            disabled={disabled}
          />
        )}
      </FormSection>
      <FormSection
        title="Access"
        description="Admins manage employees and see everyone's attendance."
      >
        <SelectField
          id="role"
          label="Role"
          required
          value={values.role}
          onChange={(e) => onChange({ role: e.target.value as Role })}
          error={errors.role}
          hint={roleLocked}
          disabled={disabled || Boolean(roleLocked)}
        >
          <option value="EMPLOYEE">Employee</option>
          <option value="ADMIN">Admin</option>
        </SelectField>
      </FormSection>
      <FormSection
        title="Employment details"
        description="Optional. Used in the directory and for report filters."
      >
        <TextField
          id="department"
          label="Department"
          value={values.department}
          onChange={(e) => onChange({ department: e.target.value })}
          error={errors.department}
          disabled={disabled}
          maxLength={100}
        />
        <TextField
          id="designation"
          label="Designation"
          value={values.designation}
          onChange={(e) => onChange({ designation: e.target.value })}
          error={errors.designation}
          disabled={disabled}
          maxLength={100}
        />
        <TextField
          id="phone"
          label="Phone"
          type="tel"
          value={values.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
          error={errors.phone}
          disabled={disabled}
          maxLength={20}
        />
        <TextField
          id="joinedOn"
          label="Joined on"
          type="date"
          value={values.joinedOn}
          onChange={(e) => onChange({ joinedOn: e.target.value })}
          error={errors.joinedOn}
          disabled={disabled}
        />
      </FormSection>
    </div>
  );
}

/** A titled group of fields: label column on wide screens, stacked on phones. */
function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="grid gap-4 py-6 first:pt-0 last:pb-0 @3xl:grid-cols-[14rem_1fr] @3xl:gap-8">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden="true">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>
      </div>
      <div className="grid content-start gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
