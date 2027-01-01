'use client';

import { ChevronRight, Plus, SearchX } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { DataTable } from '@/components/app/DataTable';
import { EmptyState } from '@/components/app/EmptyState';
import { FilterBar, FilterField, SearchInput } from '@/components/app/FilterBar';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/auth-context';
import { RoleBadge, UserStatusBadge } from '@/features/employees/badges';
import { type EmployeeListQuery, listEmployees } from '@/features/employees/employees-api';
import { errorMessage } from '@/lib/error-message';
import type { Role, UserDTO, UserStatus } from '@/lib/types';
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
  const filtered = Boolean(query.search || query.status || query.role);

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

  function clearFilters() {
    setSearch('');
    setStatus('');
    setRole('');
    applyQuery(query, { page: 1, limit: PAGE_SIZE }, setQuery, list.reload);
  }

  const rows = list.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employees"
        description={
          list.data
            ? `${list.data.meta.total} ${list.data.meta.total === 1 ? 'person' : 'people'}${filtered ? ' match the filters' : ' in total'}`
            : 'Everyone with an account'
        }
        actions={
          <Button asChild>
            <Link href="/admin/employees/new">
              <Plus aria-hidden="true" />
              New employee
            </Link>
          </Button>
        }
      />

      <FilterBar onSubmit={apply}>
        <FilterField label="Search" htmlFor="employee-search" className="min-w-56 flex-1">
          <SearchInput
            id="employee-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, email or employee code"
            maxLength={100}
          />
        </FilterField>
        <FilterField label="Status" htmlFor="employee-status">
          <NativeSelect
            id="employee-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | UserStatus)}
          >
            <NativeSelectOption value="">All statuses</NativeSelectOption>
            <NativeSelectOption value="ACTIVE">Active</NativeSelectOption>
            <NativeSelectOption value="INACTIVE">Inactive</NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <FilterField label="Role" htmlFor="employee-role">
          <NativeSelect
            id="employee-role"
            value={role}
            onChange={(e) => setRole(e.target.value as '' | Role)}
          >
            <NativeSelectOption value="">All roles</NativeSelectOption>
            <NativeSelectOption value="EMPLOYEE">Employee</NativeSelectOption>
            <NativeSelectOption value="ADMIN">Admin</NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <Button type="submit">Search</Button>
      </FilterBar>

      {list.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={list.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(list.error)}
        </Alert>
      )}

      <DataTable
        ready={list.data !== undefined}
        loading={list.loading}
        skeletonColumns={6}
        empty={
          rows.length === 0 && (
            <EmptyState
              icon={SearchX}
              title="No employees match."
              description={filtered ? 'Try a different search or clear the filters.' : undefined}
              action={
                filtered && (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )
              }
            />
          )
        }
        footer={
          list.data && (
            <Pagination
              meta={list.data.meta}
              disabled={list.loading}
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
            />
          )
        }
      >
        {/* Desktop and tablet: a table. Phones: stacked rows, so nothing scrolls sideways. */}
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Employee</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <InitialsAvatar name={e.fullName} />
                      <div className="min-w-0">
                        <Link
                          href={`/admin/employees/${e.id}`}
                          className="font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {e.fullName}
                        </Link>
                        <p className="text-xs text-muted-foreground">{e.designation ?? '—'}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{e.employeeCode}</TableCell>
                  <TableCell className="max-w-64 truncate text-muted-foreground">
                    {e.email}
                  </TableCell>
                  <TableCell>{e.department ?? '—'}</TableCell>
                  <TableCell>
                    <RoleBadge role={e.role} />
                  </TableCell>
                  <TableCell>
                    <UserStatusBadge status={e.status} />
                  </TableCell>
                  <TableCell className="w-10 text-right">
                    <Button asChild variant="ghost" size="icon-sm">
                      <Link href={`/admin/employees/${e.id}`} aria-label={`Open ${e.fullName}`}>
                        <ChevronRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <ul className="divide-y md:hidden">
          {rows.map((e) => (
            <EmployeeListItem key={e.id} employee={e} />
          ))}
        </ul>
      </DataTable>
    </div>
  );
}

function EmployeeListItem({ employee: e }: { employee: UserDTO }) {
  return (
    <li>
      <Link
        href={`/admin/employees/${e.id}`}
        className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
      >
        <InitialsAvatar name={e.fullName} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">{e.fullName}</span>
          <span className="block truncate text-xs text-muted-foreground">
            <span className="font-mono">{e.employeeCode}</span>
            {e.department && ` · ${e.department}`}
            {e.designation && ` · ${e.designation}`}
          </span>
          <span className="mt-1.5 flex items-center gap-2">
            <UserStatusBadge status={e.status} />
            <RoleBadge role={e.role} />
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}
