'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { Pagination } from '@/components/Pagination';
import { useAuth } from '@/features/auth/auth-context';
import { RoleBadge, UserStatusBadge } from '@/features/employees/badges';
import { type EmployeeListQuery, listEmployees } from '@/features/employees/employees-api';
import { errorMessage } from '@/lib/error-message';
import type { Role, UserStatus } from '@/lib/types';
import { applyQuery, useApiResource } from '@/lib/use-api-resource';

const PAGE_SIZE = 20;

/** Admin employee list (FR-EMP-03): search, filters, pagination. */
export default function EmployeesPage() {
  const { api } = useAuth();
  const [query, setQuery] = useState<EmployeeListQuery>({ page: 1, limit: PAGE_SIZE });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const [role, setRole] = useState<'' | Role>('');

  const list = useApiResource(JSON.stringify(query), (signal) => listEmployees(api, query, signal));

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyQuery(
      query,
      {
        search: search.trim() || undefined,
        status: status || undefined,
        role: role || undefined,
        page: 1,
        limit: PAGE_SIZE,
      },
      setQuery,
      list.reload,
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Employees</h1>
          {list.data && (
            <p className="mt-1 text-sm text-slate-500">{list.data.meta.total} in total</p>
          )}
        </div>
        <Link
          href="/admin/employees/new"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          New employee
        </Link>
      </header>

      <form
        onSubmit={apply}
        className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="min-w-56 flex-1 text-sm">
          <span className="mb-1 block font-medium text-slate-700">Search</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, email or employee code"
            maxLength={100}
            className="w-full rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | UserStatus)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          >
            <option value="">All</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Role</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as '' | Role)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          >
            <option value="">All</option>
            <option value="EMPLOYEE">Employee</option>
            <option value="ADMIN">Admin</option>
          </select>
        </label>
        <Button type="submit">Search</Button>
      </form>

      {list.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={list.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(list.error)}
        </Alert>
      )}

      <section
        className={`space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm ${list.loading ? 'opacity-60' : ''}`}
        aria-busy={list.loading}
      >
        {!list.data ? (
          <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
        ) : list.data.data.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No employees match.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-4">Code</th>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Department</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.data.data.map((e) => (
                    <tr key={e.id} className="text-slate-700 hover:bg-slate-50">
                      <td className="whitespace-nowrap py-2 pr-4 font-mono text-xs">
                        {e.employeeCode}
                      </td>
                      <td className="py-2 pr-4">
                        <Link
                          href={`/admin/employees/${e.id}`}
                          className="font-medium text-slate-900 hover:text-amber-700"
                        >
                          {e.fullName}
                        </Link>
                      </td>
                      <td className="py-2 pr-4">{e.email}</td>
                      <td className="py-2 pr-4">{e.department ?? '—'}</td>
                      <td className="py-2 pr-4">
                        <RoleBadge role={e.role} />
                      </td>
                      <td className="py-2">
                        <UserStatusBadge status={e.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              meta={list.data.meta}
              disabled={list.loading}
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
            />
          </>
        )}
      </section>
    </div>
  );
}
