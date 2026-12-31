'use client';

import { SelectField, TextField } from '@/components/Field';
import type { Role } from '@/lib/types';
import type { EmployeeFormValues } from './employee-form';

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
    <div className="grid gap-4 sm:grid-cols-2">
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
        <TextField
          id="password"
          label="Temporary password"
          type="password"
          required
          value={values.password}
          onChange={(e) => onChange({ password: e.target.value })}
          error={errors.password}
          hint="8–72 characters with a letter and a digit. Share it with the employee securely."
          disabled={disabled}
          autoComplete="new-password"
        />
      )}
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
    </div>
  );
}
