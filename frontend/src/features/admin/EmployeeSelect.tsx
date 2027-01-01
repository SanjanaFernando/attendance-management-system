'use client';

import { FilterField } from '@/components/app/FilterBar';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import { listEmployees } from '@/features/employees/employees-api';
import { useApiResource } from '@/lib/use-api-resource';

/** Largest page the API allows. Enough for this company size; a searchable picker would replace it. */
const MAX = 100;

/** "All employees" plus every employee by name, inactive ones marked. Value is the employee id or ''. */
export function EmployeeSelect({
  value,
  onChange,
  id = 'employee',
}: {
  value: string;
  onChange: (employeeId: string) => void;
  id?: string;
}) {
  const { api } = useAuth();
  const employees = useApiResource('employee-options', (signal) =>
    listEmployees(api, { sort: 'fullName', limit: MAX }, signal),
  );
  const options = employees.data?.data ?? [];
  const truncated = (employees.data?.meta.total ?? 0) > MAX;

  return (
    <FilterField label="Employee" htmlFor={id}>
      <NativeSelect
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!employees.data}
        className="max-w-64"
        aria-describedby={truncated ? `${id}-truncated` : undefined}
      >
        <NativeSelectOption value="">All employees</NativeSelectOption>
        {options.map((e) => (
          <NativeSelectOption key={e.id} value={e.id}>
            {e.fullName} ({e.employeeCode}){e.status === 'INACTIVE' ? ' · inactive' : ''}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {truncated && (
        <span id={`${id}-truncated`} className="text-xs text-muted-foreground">
          Showing the first {MAX} by name.
        </span>
      )}
    </FilterField>
  );
}
