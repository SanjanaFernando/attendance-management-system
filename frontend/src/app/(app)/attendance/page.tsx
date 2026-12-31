'use client';

import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { Pagination } from '@/components/Pagination';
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
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">My attendance</h1>
        <p className="mt-1 text-sm text-slate-500">
          {meta
            ? `${formatWorkDate(meta.from)} – ${formatWorkDate(meta.to)}`
            : 'Your check-ins and check-outs'}
        </p>
      </header>

      <form
        onSubmit={apply}
        className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">From</span>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">To</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | SessionStatus)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          >
            <option value="">All</option>
            <option value="OPEN">In progress</option>
            <option value="CLOSED">Closed</option>
          </select>
        </label>
        <div className="flex gap-2">
          <Button type="submit">Apply</Button>
          <Button variant="secondary" onClick={reset}>
            Reset
          </Button>
        </div>
        <p className="w-full text-xs text-slate-500">
          Leave the dates empty for the last 30 days. Ranges can span up to 366 days.
        </p>
      </form>

      {formError && <Alert tone="error">{formError}</Alert>}
      {history.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={history.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(history.error, {
            VALIDATION_ERROR: 'Check the dates: the range can span at most 366 days.',
          })}
        </Alert>
      )}

      <section
        className={`space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm ${
          history.loading ? 'opacity-60' : ''
        }`}
        aria-busy={history.loading}
      >
        {history.data ? (
          <>
            <SessionsTable sessions={history.data.data} emptyText="No sessions in this period." />
            {meta && (
              <Pagination
                meta={meta}
                disabled={history.loading}
                onPage={(page) => setQuery((q) => ({ ...q, page }))}
              />
            )}
          </>
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
        )}
      </section>
    </div>
  );
}
