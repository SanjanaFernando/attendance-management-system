import { type PipelineStage, Types } from 'mongoose';
import { clock } from '../../lib/clock.js';
import { type DateRange, resolveDateRange } from '../../lib/date-range.js';
import { type PaginationMeta, paginationMeta, skipFor } from '../../lib/pagination.js';
import { toCsv } from '../../lib/csv.js';
import { toLocalDateTime, toWorkDate } from '../../lib/time.js';
import { AttendanceSession } from '../attendance/attendance.model.js';
import { type EmployeeRefDTO, toEmployeeRef } from '../users/user.mapper.js';
import { User, type UserStatus } from '../users/user.model.js';
import type { AttendanceSummaryQuery } from './reports.schemas.js';

export interface ReportSettings {
  /** MAX_SESSION_HOURS: open sessions older than this are flagged (BR-14). */
  maxSessionHours: number;
  /** APP_TIMEZONE: defines "today" (ADR-006). */
  timeZone: string;
}

/** True if an open session that started at `openSince` has run longer than MAX_SESSION_HOURS. */
function exceedsMax(openSince: Date, now: Date, settings: ReportSettings): boolean {
  return now.getTime() - openSince.getTime() > settings.maxSessionHours * 3_600_000;
}

export interface SummaryRowDTO {
  workDate: string;
  employee: EmployeeRefDTO;
  sessions: number;
  /** Closed sessions only: open sessions contribute 0, so totals never include speculative time. */
  totalSeconds: number;
  firstCheckInAt: string;
  lastCheckOutAt: string | null;
  hasOpenSession: boolean;
  /** An open session that has run longer than MAX_SESSION_HOURS (likely a forgotten check-out). */
  exceedsMaxDuration: boolean;
}

export type SummaryMeta = PaginationMeta & DateRange & { grandTotalSeconds: number };

interface AggregatedRow {
  _id: { employeeId: Types.ObjectId; workDate: string };
  sessions: number;
  totalSeconds: number;
  firstCheckInAt: Date;
  lastCheckOutAt: Date | null;
  openSince: Date | null;
  employee: { _id: Types.ObjectId; employeeCode: string; fullName: string; status: UserStatus };
}

interface AggregationResult {
  rows: AggregatedRow[];
  totals: { count: number; seconds: number }[];
}

/** Summary filters without pagination: shared by the paginated JSON report and the CSV export. */
export type SummaryFilters = Pick<
  AttendanceSummaryQuery,
  'from' | 'to' | 'employeeId' | 'department'
>;

/**
 * Pipeline stages that produce one row per employee per work date, sorted by workDate desc, then
 * employeeCode asc (docs/03-database-design.md §6.5). Also enforces from ≤ to and the 366-day cap.
 */
async function summaryStages(
  filters: SummaryFilters,
): Promise<{ range: DateRange; stages: PipelineStage[] }> {
  // Both ends are given, so `today` is irrelevant; this enforces from ≤ to and the 366-day cap.
  const range = resolveDateRange({ from: filters.from, to: filters.to }, filters.to);

  const conditions: Record<string, unknown>[] = [
    { workDate: { $gte: range.from, $lte: range.to } },
  ];
  if (filters.employeeId) {
    conditions.push({ employeeId: new Types.ObjectId(filters.employeeId) });
  }
  if (filters.department) {
    // Resolved to ids up front so the pipeline starts with a plain, indexed $match.
    const ids = await User.find({ department: filters.department }).distinct('_id');
    conditions.push({ employeeId: { $in: ids } });
  }

  const stages: PipelineStage[] = [
    { $match: { $and: conditions } },
    {
      $group: {
        _id: { employeeId: '$employeeId', workDate: '$workDate' },
        sessions: { $sum: 1 },
        totalSeconds: { $sum: { $ifNull: ['$durationSeconds', 0] } },
        firstCheckInAt: { $min: '$checkInAt' },
        // $max / $min ignore nulls: lastCheckOutAt is null only if no session that day is closed.
        lastCheckOutAt: { $max: '$checkOutAt' },
        openSince: { $min: { $cond: [{ $eq: ['$status', 'OPEN'] }, '$checkInAt', null] } },
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: '_id.employeeId',
        foreignField: '_id',
        as: 'employee',
        pipeline: [{ $project: { employeeCode: 1, fullName: 1, status: 1 } }],
      },
    },
    { $unwind: '$employee' },
    { $sort: { '_id.workDate': -1, 'employee.employeeCode': 1 } },
  ];
  return { range, stages };
}

function toSummaryRow(row: AggregatedRow, now: Date, settings: ReportSettings): SummaryRowDTO {
  return {
    workDate: row._id.workDate,
    employee: toEmployeeRef(row.employee),
    sessions: row.sessions,
    totalSeconds: row.totalSeconds,
    firstCheckInAt: row.firstCheckInAt.toISOString(),
    lastCheckOutAt: row.lastCheckOutAt ? row.lastCheckOutAt.toISOString() : null,
    hasOpenSession: row.openSince !== null,
    exceedsMaxDuration: row.openSince !== null && exceedsMax(row.openSince, now, settings),
  };
}

/**
 * Per employee, per work date totals for a date range (FR-REP-01, docs/03-database-design.md §6.5).
 * Only days with at least one session appear (no "absent" rows, A-08). Deactivated employees' past
 * days are included, marked INACTIVE (BR-05).
 */
export async function getAttendanceSummary(
  query: AttendanceSummaryQuery,
  settings: ReportSettings,
): Promise<{ data: SummaryRowDTO[]; meta: SummaryMeta }> {
  const { range, stages } = await summaryStages(query);

  const [result] = await AttendanceSession.aggregate<AggregationResult>([
    ...stages,
    {
      $facet: {
        rows: [{ $skip: skipFor(query) }, { $limit: query.limit }],
        totals: [{ $group: { _id: null, count: { $sum: 1 }, seconds: { $sum: '$totalSeconds' } } }],
      },
    },
  ]);
  const totals = result?.totals[0] ?? { count: 0, seconds: 0 };
  const now = clock.now();

  return {
    data: (result?.rows ?? []).map((row) => toSummaryRow(row, now, settings)),
    meta: {
      ...paginationMeta(query, totals.count),
      ...range,
      grandTotalSeconds: totals.seconds,
    },
  };
}

/**
 * Every summary row for the range, unpaginated, for the CSV export (FR-REP-03). The range is capped at
 * 366 days like the JSON report, and there is at most one row per employee per day, so the result is
 * bounded by employees × 366.
 */
export async function getAllSummaryRows(
  filters: SummaryFilters,
  settings: ReportSettings,
): Promise<{ range: DateRange; rows: SummaryRowDTO[] }> {
  const { range, stages } = await summaryStages(filters);
  const rows = await AttendanceSession.aggregate<AggregatedRow>(stages);
  const now = clock.now();
  return { range, rows: rows.map((row) => toSummaryRow(row, now, settings)) };
}

const hoursMinutes = (seconds: number): string =>
  `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;

/**
 * The summary for a range as a CSV file (FR-REP-03). Same rows, order and rules as the JSON report;
 * times are in the company timezone (named in the header) because the file is read by people.
 */
export async function exportAttendanceSummaryCsv(
  filters: SummaryFilters,
  settings: ReportSettings,
): Promise<{ filename: string; csv: string }> {
  const { range, rows } = await getAllSummaryRows(filters, settings);
  const tz = settings.timeZone;
  const local = (iso: string | null) => (iso ? toLocalDateTime(new Date(iso), tz) : null);

  const csv = toCsv(
    [
      'Work date',
      'Employee code',
      'Employee name',
      'Employee status',
      'Sessions',
      'Worked (h:mm)',
      'Worked seconds',
      `First check-in (${tz})`,
      `Last check-out (${tz})`,
      'Open session',
      'Open too long',
    ],
    rows.map((row) => [
      row.workDate,
      row.employee.employeeCode,
      row.employee.fullName,
      row.employee.status,
      row.sessions,
      hoursMinutes(row.totalSeconds),
      row.totalSeconds,
      local(row.firstCheckInAt),
      local(row.lastCheckOutAt),
      row.hasOpenSession ? 'yes' : 'no',
      row.exceedsMaxDuration ? 'yes' : 'no',
    ]),
  );

  return { filename: `attendance-summary_${range.from}_${range.to}.csv`, csv };
}

export interface CheckedInRowDTO {
  employee: EmployeeRefDTO;
  sessionId: string;
  checkInAt: string;
  exceedsMaxDuration: boolean;
}

export interface TodayOverviewDTO {
  workDate: string;
  /** Employees whose status is ACTIVE (inactive users are excluded). */
  activeEmployees: number;
  /** ACTIVE employees with at least one session on today's work date, open or closed. */
  attendedToday: number;
  /**
   * Every open session, including ones started on an earlier day (forgotten check-outs, EC-08), oldest
   * first, so the sessions most likely to need a force-close are at the top. At most one per employee.
   */
  currentlyCheckedIn: CheckedInRowDTO[];
}

/** Live overview for admins (FR-REP-02, API spec §3.19). */
export async function getTodayOverview(settings: ReportSettings): Promise<TodayOverviewDTO> {
  const now = clock.now();
  const workDate = toWorkDate(now, settings.timeZone);

  const [activeEmployees, attendedIds, openSessions] = await Promise.all([
    User.countDocuments({ status: 'ACTIVE' }),
    AttendanceSession.distinct('employeeId', { workDate }),
    AttendanceSession.find({ status: 'OPEN' }).sort({ checkInAt: 1, _id: 1 }).lean(),
  ]);

  const ids = [...new Set([...attendedIds, ...openSessions.map((s) => s.employeeId)])];
  const employees = await User.find({ _id: { $in: ids } })
    .select('employeeCode fullName status')
    .lean();
  const byId = new Map(employees.map((e) => [e._id.toString(), e]));

  const attendedToday = attendedIds.filter(
    (id) => byId.get(id.toString())?.status === 'ACTIVE',
  ).length;

  const currentlyCheckedIn = openSessions.map((session): CheckedInRowDTO => {
    const employee = byId.get(session.employeeId.toString());
    if (!employee) {
      // Users are never deleted (BR-05), so this indicates corrupted data.
      throw new Error(`Session ${session._id.toString()} references a missing employee`);
    }
    return {
      employee: toEmployeeRef(employee),
      sessionId: session._id.toString(),
      checkInAt: session.checkInAt.toISOString(),
      exceedsMaxDuration: exceedsMax(session.checkInAt, now, settings),
    };
  });

  return { workDate, activeEmployees, attendedToday, currentlyCheckedIn };
}
