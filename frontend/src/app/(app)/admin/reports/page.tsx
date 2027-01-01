'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { Pagination } from '@/components/Pagination';
import {
  downloadSummaryCsv,
  getAttendanceSummary,
  type SummaryQuery,
} from '@/features/admin/admin-api';
import { EmployeeSelect } from '@/features/admin/EmployeeSelect';
import { useAuth } from '@/features/auth/auth-context';
import { APP_TIMEZONE } from '@/lib/config';
import { monthStart, todayIn } from '@/lib/dates';
import { errorMessage } from '@/lib/error-message';
import { formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { applyQuery, useApiResource } from '@/lib/use-api-resource';

const PAGE_SIZE = 50;

function defaultRange(): { from: string; to: string } {
  const today = todayIn(APP_TIMEZONE);
  return { from: monthStart(today), to: today };
}

/** Attendance summary per employee per day (FR-REP-01, FR-UI-05). Defaults to this month so far. */
export default function ReportsPage() {
  const { api } = useAuth();
  const [initial] = useState(defaultRange);
  const [query, setQuery] = useState<SummaryQuery>({ ...initial, page: 1, limit: PAGE_SIZE });
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const report = useApiResource(JSON.stringify(query), (signal) =>
    getAttendanceSummary(api, query, signal),
  );
  const meta = report.data?.meta;

  /** Exports the applied filters (what the table shows), not unsaved edits in the form. */
  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const { from: f, to: t, employeeId: e, department: d } = query;
      const { blob, filename } = await downloadSummaryCsv(api, {
        from: f,
        to: t,
        employeeId: e,
        department: d,
      });
      saveFile(blob, filename ?? `attendance-summary_${f}_${t}.csv`);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!from || !to) {
      setFormError('Choose both a start and an end date.');
      return;
    }
    if (from > to) {
      setFormError('The start date must be on or before the end date.');
      return;
    }
    setFormError(null);
    applyQuery(
      query,
      {
        from,
        to,
        employeeId: employeeId || undefined,
        department: department.trim() || undefined,
        page: 1,
        limit: PAGE_SIZE,
      },
      setQuery,
      report.reload,
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Attendance report</h1>
          <p className="mt-1 text-sm text-slate-500">
            {meta
              ? `${formatWorkDate(meta.from)} – ${formatWorkDate(meta.to)}`
              : 'Worked time per employee per day'}
          </p>
        </div>
        {meta && (
          <div className="flex flex-wrap items-end gap-6">
            <dl className="flex gap-6 text-sm">
              <div>
                <dt className="text-slate-500">Employee-days</dt>
                <dd className="text-lg font-semibold tabular-nums text-slate-900">{meta.total}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Total worked</dt>
                <dd className="text-lg font-semibold tabular-nums text-slate-900">
                  {formatDuration(meta.grandTotalSeconds)}
                </dd>
              </div>
            </dl>
            <Button
              variant="secondary"
              onClick={() => void exportCsv()}
              disabled={exporting || meta.total === 0}
              title="Every row of the current report, as a spreadsheet file"
            >
              {exporting ? 'Exporting…' : 'Download CSV'}
            </Button>
          </div>
        )}
      </header>

      <form
        onSubmit={apply}
        className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">From</span>
          <input
            type="date"
            required
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">To</span>
          <input
            type="date"
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <EmployeeSelect value={employeeId} onChange={setEmployeeId} />
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Department</span>
          <input
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Exact name, e.g. Operations"
            maxLength={100}
            className="rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        <Button type="submit" disabled={report.loading}>
          {report.loading ? 'Running…' : 'Run report'}
        </Button>
        <p className="w-full text-xs text-slate-500">
          Open sessions count 0 until they are closed. Ranges can span up to 366 days.
        </p>
      </form>

      {formError && <Alert tone="error">{formError}</Alert>}
      {exportError && <Alert tone="error">The export failed: {exportError}</Alert>}
      {report.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={report.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(report.error, {
            VALIDATION_ERROR: 'Check the filters: the range can span at most 366 days.',
          })}
        </Alert>
      )}

      <section
        className={`space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm ${report.loading ? 'opacity-60' : ''}`}
        aria-busy={report.loading}
      >
        {!report.data ? (
          <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
        ) : report.data.data.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No attendance in this period.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Employee</th>
                    <th className="py-2 pr-4 text-right">Sessions</th>
                    <th className="py-2 pr-4 text-right">Worked</th>
                    <th className="py-2 pr-4">First in</th>
                    <th className="py-2 pr-4">Last out</th>
                    <th className="py-2">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.data.data.map((row) => (
                    <tr key={`${row.workDate}:${row.employee.id}`} className="text-slate-700">
                      <td className="whitespace-nowrap py-2 pr-4">
                        {formatWorkDate(row.workDate)}
                      </td>
                      <td className="py-2 pr-4">
                        <Link
                          href={`/admin/employees/${row.employee.id}`}
                          className="font-medium text-slate-900 hover:text-amber-700"
                        >
                          {row.employee.fullName}
                        </Link>
                        <span className="ml-2 font-mono text-xs text-slate-500">
                          {row.employee.employeeCode}
                          {row.employee.status === 'INACTIVE' && ' · inactive'}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.sessions}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">
                        {formatDuration(row.totalSeconds)}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">
                        {formatTime(row.firstCheckInAt, APP_TIMEZONE)}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">
                        {row.lastCheckOutAt ? formatTime(row.lastCheckOutAt, APP_TIMEZONE) : '—'}
                      </td>
                      <td className="space-x-1 py-2">
                        {row.exceedsMaxDuration ? (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200">
                            Open too long
                          </span>
                        ) : (
                          row.hasOpenSession && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                              In progress
                            </span>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              meta={report.data.meta}
              disabled={report.loading}
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
            />
          </>
        )}
      </section>
    </div>
  );
}
