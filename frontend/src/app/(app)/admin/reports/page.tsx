'use client';

import {
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Timer,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, Fragment, useState } from 'react';
import { DataTable } from '@/components/app/DataTable';
import { EmptyState } from '@/components/app/EmptyState';
import { DateRangeFilter, FilterBar, FilterField } from '@/components/app/FilterBar';
import { InitialsAvatar } from '@/components/app/InitialsAvatar';
import { PageHeader } from '@/components/app/PageHeader';
import { StatCard, StatGrid } from '@/components/app/StatCard';
import { StatusBadge } from '@/components/app/StatusBadge';
import { Alert } from '@/components/Alert';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  downloadSummaryCsv,
  getAttendanceSummary,
  type SummaryQuery,
  type SummaryRow,
} from '@/features/admin/admin-api';
import { DaySessions } from '@/features/admin/DaySessions';
import { EmployeeSelect } from '@/features/admin/EmployeeSelect';
import { useAuth } from '@/features/auth/auth-context';
import { APP_TIMEZONE } from '@/lib/config';
import { addMonths, monthRange, todayIn } from '@/lib/dates';
import { errorMessage } from '@/lib/error-message';
import { formatDuration, formatTime, formatWorkDate } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { cn } from '@/lib/utils';
import { applyQuery, useApiResource } from '@/lib/use-api-resource';

const PAGE_SIZE = 50;
const COLUMNS = 7;

const monthLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
const formatMonth = (yearMonth: string) => monthLabel.format(new Date(`${yearMonth}-01T00:00:00Z`));

function initialState() {
  const today = todayIn(APP_TIMEZONE);
  const month = today.slice(0, 7);
  return { today, month, ...monthRange(month, today) };
}

const rowKey = (row: SummaryRow) => `${row.workDate}:${row.employee.id}`;

/**
 * Attendance summary per employee per day (FR-REP-01, FR-UI-05). Defaults to this month so far. A
 * month picker fills the same from/to filters the API takes; a custom range is still available.
 */
export default function ReportsPage() {
  const { api } = useAuth();
  const [initial] = useState(initialState);
  const [mode, setMode] = useState<'month' | 'custom'>('month');
  const [month, setMonth] = useState(initial.month);
  const [query, setQuery] = useState<SummaryQuery>({
    from: initial.from,
    to: initial.to,
    page: 1,
    limit: PAGE_SIZE,
  });
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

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

  function run(nextFrom: string, nextTo: string) {
    if (!nextFrom || !nextTo) {
      setFormError('Choose both a start and an end date.');
      return;
    }
    if (nextFrom > nextTo) {
      setFormError('The start date must be on or before the end date.');
      return;
    }
    setFormError(null);
    setExpanded(new Set());
    applyQuery(
      query,
      {
        from: nextFrom,
        to: nextTo,
        employeeId: employeeId || undefined,
        department: department.trim() || undefined,
        page: 1,
        limit: PAGE_SIZE,
      },
      setQuery,
      report.reload,
    );
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(from, to);
  }

  /** Picking a month runs the report right away, with the employee and department in the form. */
  function chooseMonth(next: string) {
    if (!/^\d{4}-\d{2}$/.test(next) || next > initial.month) return;
    const range = monthRange(next, todayIn(APP_TIMEZONE));
    setMonth(next);
    setFrom(range.from);
    setTo(range.to);
    run(range.from, range.to);
  }

  function toggle(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const rows = report.data?.data ?? [];
  const average = meta && meta.total > 0 ? meta.grandTotalSeconds / meta.total : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance report"
        description={
          meta
            ? `${mode === 'month' && meta.from.startsWith(month) ? `${formatMonth(month)} · ` : ''}${formatWorkDate(meta.from)} – ${formatWorkDate(meta.to)}`
            : 'Worked time per employee per day'
        }
        actions={
          <Button
            variant="outline"
            onClick={() => void exportCsv()}
            disabled={exporting || !meta || meta.total === 0}
            title="Every row of the current report, as a spreadsheet file"
          >
            <Download aria-hidden="true" />
            {exporting ? 'Exporting…' : 'Download CSV'}
          </Button>
        }
      />

      <FilterBar
        onSubmit={apply}
        hint="Open sessions count 0 until they are closed. Ranges can span up to 366 days."
      >
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground" id="period-label">
            Period
          </span>
          <div
            role="group"
            aria-labelledby="period-label"
            className="inline-flex h-9 rounded-md border bg-muted/40 p-0.5"
          >
            {(['month', 'custom'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'rounded-[5px] px-3 text-sm font-medium transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  mode === m
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {m === 'month' ? 'Month' : 'Custom range'}
              </button>
            ))}
          </div>
        </div>

        {mode === 'month' ? (
          <FilterField label="Month" htmlFor="report-month">
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous month"
                onClick={() => chooseMonth(addMonths(month, -1))}
                disabled={report.loading}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Input
                id="report-month"
                type="month"
                value={month}
                max={initial.month}
                onChange={(e) => chooseMonth(e.target.value)}
                className="w-auto"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Next month"
                onClick={() => chooseMonth(addMonths(month, 1))}
                disabled={report.loading || month >= initial.month}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </FilterField>
        ) : (
          <DateRangeFilter
            from={from}
            to={to}
            onFromChange={setFrom}
            onToChange={setTo}
            required
            idPrefix="report"
          />
        )}

        <EmployeeSelect value={employeeId} onChange={setEmployeeId} />
        <FilterField label="Department" htmlFor="report-department">
          <Input
            id="report-department"
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Exact name, e.g. Operations"
            maxLength={100}
            className="w-56"
          />
        </FilterField>
        <Button type="submit" disabled={report.loading}>
          {report.loading ? 'Running…' : 'Run report'}
        </Button>
      </FilterBar>

      {formError && <Alert tone="error">{formError}</Alert>}
      {exportError && <Alert tone="error">The export failed: {exportError}</Alert>}
      {report.error !== undefined && (
        <Alert
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={report.reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(report.error, {
            VALIDATION_ERROR: 'Check the filters: the range can span at most 366 days.',
          })}
        </Alert>
      )}

      {meta && (
        <StatGrid className="lg:grid-cols-3">
          <StatCard
            label="Total worked"
            value={formatDuration(meta.grandTotalSeconds)}
            hint="Closed sessions, whole period"
            icon={Clock}
            tone="blue"
          />
          <StatCard
            label="Employee-days"
            value={meta.total}
            hint="Days with at least one session"
            icon={UsersRound}
            tone="teal"
          />
          <StatCard
            label="Average per employee-day"
            value={meta.total > 0 ? formatDuration(average) : '—'}
            icon={Timer}
            tone="navy"
            className="col-span-2 lg:col-span-1"
          />
        </StatGrid>
      )}

      <DataTable
        ready={report.data !== undefined}
        loading={report.loading}
        skeletonColumns={COLUMNS}
        empty={
          rows.length === 0 && (
            <EmptyState
              icon={ChartNoAxesColumn}
              title="No attendance in this period."
              description="Try another month, or clear the employee and department filters."
            />
          )
        }
        footer={
          meta && (
            <Pagination
              meta={meta}
              disabled={report.loading}
              onPage={(page) => {
                setExpanded(new Set());
                setQuery((q) => ({ ...q, page }));
              }}
            />
          )
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Employee</TableHead>
              <TableHead className="text-right">Sessions</TableHead>
              <TableHead className="text-right">Worked</TableHead>
              <TableHead>First in</TableHead>
              <TableHead>Last out</TableHead>
              <TableHead>Flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const key = rowKey(row);
              const open = expanded.has(key);
              const panelId = `day-${key.replace(/[^a-zA-Z0-9-]/g, '-')}`;
              return (
                <Fragment key={key}>
                  <TableRow className={cn(open && 'bg-muted/40 hover:bg-muted/40')}>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        aria-expanded={open}
                        aria-controls={panelId}
                        className="-mx-1.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={cn(
                            'size-4 text-muted-foreground transition-transform duration-200',
                            open && 'rotate-90',
                          )}
                        />
                        {formatWorkDate(row.workDate)}
                        <span className="sr-only">
                          {open ? ', hide sessions' : ', show sessions'}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <InitialsAvatar name={row.employee.fullName} size="sm" />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/employees/${row.employee.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {row.employee.fullName}
                          </Link>
                          <p className="font-mono text-xs text-muted-foreground">
                            {row.employee.employeeCode}
                            {row.employee.status === 'INACTIVE' && ' · inactive'}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.sessions}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatDuration(row.totalSeconds)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatTime(row.firstCheckInAt, APP_TIMEZONE)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {row.lastCheckOutAt ? formatTime(row.lastCheckOutAt, APP_TIMEZONE) : '—'}
                    </TableCell>
                    <TableCell>
                      {row.exceedsMaxDuration ? (
                        <StatusBadge tone="danger">Open too long</StatusBadge>
                      ) : (
                        row.hasOpenSession && (
                          <StatusBadge tone="success" dot>
                            In progress
                          </StatusBadge>
                        )
                      )}
                    </TableCell>
                  </TableRow>
                  {open && (
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableCell
                        id={panelId}
                        colSpan={COLUMNS}
                        className="px-4 py-3 pl-11 whitespace-normal duration-200 motion-safe:animate-in motion-safe:fade-in-0"
                      >
                        <DaySessions employeeId={row.employee.id} workDate={row.workDate} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </DataTable>
    </div>
  );
}
