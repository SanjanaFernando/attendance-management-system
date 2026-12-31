'use client';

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
    <label className="text-sm" htmlFor={id}>
      <span className="mb-1 block font-medium text-slate-700">Employee</span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!employees.data}
        className="max-w-64 rounded-md border border-slate-300 px-3 py-1.5"
      >
        <option value="">All employees</option>
        {options.map((e) => (
          <option key={e.id} value={e.id}>
            {e.fullName} ({e.employeeCode}){e.status === 'INACTIVE' ? ' · inactive' : ''}
          </option>
        ))}
      </select>
      {truncated && (
        <span className="mt-1 block text-xs text-slate-500">Showing the first {MAX} by name.</span>
      )}
    </label>
  );
}
