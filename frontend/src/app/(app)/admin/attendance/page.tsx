'use client';

import { type FormEvent, useState } from 'react';
import { DataTable } from '@/components/app/DataTable';
import { DateRangeFilter, FilterBar, FilterField } from '@/components/app/FilterBar';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { type AdminSessionsQuery, listAllSessions } from '@/features/admin/admin-api';
import { EmployeeSelect } from '@/features/admin/EmployeeSelect';
import { SessionsTable } from '@/features/attendance/SessionsTable';
import { useAuth } from '@/features/auth/auth-context';
import { errorMessage } from '@/lib/error-message';
import { formatWorkDate } from '@/lib/format';
import type { SessionStatus } from '@/lib/types';
import { applyQuery, useApiResource } from '@/lib/use-api-resource';

const PAGE_SIZE = 25;

/** All employees' sessions (FR-ATT-06). Defaults to the server's last 30 days. */
export default function AdminAttendancePage() {
  const { api } = useAuth();
  const [query, setQuery] = useState<AdminSessionsQuery>({ page: 1, limit: PAGE_SIZE });
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<'' | SessionStatus>('');
  const [formError, setFormError] = useState<string | null>(null);

  const sessions = useApiResource(JSON.stringify(query), (signal) =>
    listAllSessions(api, query, signal),
  );
  const meta = sessions.data?.meta;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from && to && from > to) {
      setFormError('The start date must be on or before the end date.');
      return;
    }
    setFormError(null);
    applyQuery(
      query,
      {
        employeeId: employeeId || undefined,
        from: from || undefined,
        to: to || undefined,
        status: status || undefined,
        page: 1,
        limit: PAGE_SIZE,
      },
      setQuery,
      sessions.reload,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team attendance"
        description={
          meta
            ? `${formatWorkDate(meta.from)} – ${formatWorkDate(meta.to)} · ${meta.total} ${meta.total === 1 ? 'session' : 'sessions'}`
            : 'Check-ins and check-outs of all employees'
        }
      />

      <FilterBar
        onSubmit={apply}
        hint="Leave the dates empty for the last 30 days. Ranges can span up to 366 days."
      >
        <EmployeeSelect value={employeeId} onChange={setEmployeeId} />
        <DateRangeFilter from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
        <FilterField label="Status" htmlFor="team-status">
          <NativeSelect
            id="team-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | SessionStatus)}
          >
            <NativeSelectOption value="">All</NativeSelectOption>
            <NativeSelectOption value="OPEN">In progress</NativeSelectOption>
            <NativeSelectOption value="CLOSED">Closed</NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <Button type="submit">Apply</Button>
      </FilterBar>

      {formError && <Alert tone="error">{formError}</Alert>}
      {sessions.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={sessions.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(sessions.error, {
            VALIDATION_ERROR: 'Check the filters: the range can span at most 366 days.',
          })}
        </Alert>
      )}

      <DataTable
        ready={sessions.data !== undefined}
        loading={sessions.loading}
        skeletonColumns={5}
        footer={
          meta &&
          meta.total > 0 && (
            <Pagination
              meta={meta}
              disabled={sessions.loading}
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
            />
          )
        }
      >
        {sessions.data && (
          <SessionsTable sessions={sessions.data.data} emptyText="No sessions match." />
        )}
      </DataTable>
    </div>
  );
}
