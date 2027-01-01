'use client';

import { type FormEvent, useState } from 'react';
import { DataTable } from '@/components/app/DataTable';
import { DateRangeFilter, FilterBar, FilterField } from '@/components/app/FilterBar';
import { PageHeader } from '@/components/app/PageHeader';
import { Alert } from '@/components/Alert';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import { getMySessions, type MySessionsQuery } from '@/features/attendance/attendance-api';
import { SessionsTable } from '@/features/attendance/SessionsTable';
import { errorMessage } from '@/lib/error-message';
import { formatWorkDate } from '@/lib/format';
import type { SessionStatus } from '@/lib/types';
import { applyQuery, useApiResource } from '@/lib/use-api-resource';

const PAGE_SIZE = 20;

/** Own attendance history (FR-UI-03). Defaults to the server's last 30 days. */
export default function AttendanceHistoryPage() {
  const { api } = useAuth();
  const [query, setQuery] = useState<MySessionsQuery>({ page: 1, limit: PAGE_SIZE });

  // Form fields are separate from the applied query, so nothing is fetched while typing.
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<'' | SessionStatus>('');
  const [formError, setFormError] = useState<string | null>(null);

  const history = useApiResource(JSON.stringify(query), (signal) =>
    getMySessions(api, query, signal),
  );
  const meta = history.data?.meta;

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
        from: from || undefined,
        to: to || undefined,
        status: status || undefined,
        page: 1,
        limit: PAGE_SIZE,
      },
      setQuery,
      history.reload,
    );
  }

  function reset() {
    setFrom('');
    setTo('');
    setStatus('');
    setFormError(null);
    applyQuery(query, { page: 1, limit: PAGE_SIZE }, setQuery, history.reload);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My attendance"
        description={
          meta
            ? `${formatWorkDate(meta.from)} – ${formatWorkDate(meta.to)} · ${meta.total} ${meta.total === 1 ? 'session' : 'sessions'}`
            : 'Your check-ins and check-outs'
        }
      />

      <FilterBar
        onSubmit={apply}
        hint="Leave the dates empty for the last 30 days. Ranges can span up to 366 days."
      >
        <DateRangeFilter from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
        <FilterField label="Status" htmlFor="history-status">
          <NativeSelect
            id="history-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | SessionStatus)}
          >
            <NativeSelectOption value="">All</NativeSelectOption>
            <NativeSelectOption value="OPEN">In progress</NativeSelectOption>
            <NativeSelectOption value="CLOSED">Closed</NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <div className="flex gap-2">
          <Button type="submit">Apply</Button>
          <Button variant="outline" onClick={reset}>
            Reset
          </Button>
        </div>
      </FilterBar>

      {formError && <Alert tone="error">{formError}</Alert>}
      {history.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={history.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(history.error, {
            VALIDATION_ERROR: 'Check the dates: the range can span at most 366 days.',
          })}
        </Alert>
      )}

      <DataTable
        ready={history.data !== undefined}
        loading={history.loading}
        skeletonColumns={4}
        footer={
          meta &&
          meta.total > 0 && (
            <Pagination
              meta={meta}
              disabled={history.loading}
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
            />
          )
        }
      >
        {history.data && (
          <SessionsTable sessions={history.data.data} emptyText="No sessions in this period." />
        )}
      </DataTable>
    </div>
  );
}
