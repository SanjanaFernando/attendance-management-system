import { type PipelineStage, Types } from 'mongoose';
import { clock } from '../../lib/clock.js';
import { type DateRange, resolveDateRange } from '../../lib/date-range.js';
import { type PaginationMeta, paginationMeta, skipFor } from '../../lib/pagination.js';
import { AttendanceSession } from '../attendance/attendance.model.js';
import { type EmployeeRefDTO, toEmployeeRef } from '../users/user.mapper.js';
import { User, type UserStatus } from '../users/user.model.js';
import type { AttendanceSummaryQuery } from './reports.schemas.js';

export interface ReportSettings {
  /** MAX_SESSION_HOURS: open sessions older than this are flagged (BR-14). */
  maxSessionHours: number;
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

/**
 * Per employee, per work date totals for a date range (FR-REP-01, docs/03-database-design.md §6.5).
 * Only days with at least one session appear (no "absent" rows, A-08). Deactivated employees' past
 * days are included, marked INACTIVE (BR-05).
 */
export async function getAttendanceSummary(
  query: AttendanceSummaryQuery,
  settings: ReportSettings,
): Promise<{ data: SummaryRowDTO[]; meta: SummaryMeta }> {
  // Both ends are given, so `today` is irrelevant; this enforces from ≤ to and the 366-day cap.
  const range = resolveDateRange({ from: query.from, to: query.to }, query.to);

  const conditions: Record<string, unknown>[] = [
    { workDate: { $gte: range.from, $lte: range.to } },
  ];
  if (query.employeeId) {
    conditions.push({ employeeId: new Types.ObjectId(query.employeeId) });
  }
  if (query.department) {
    // Resolved to ids up front so the pipeline starts with a plain, indexed $match.
    const ids = await User.find({ department: query.department }).distinct('_id');
    conditions.push({ employeeId: { $in: ids } });
  }

  const pipeline: PipelineStage[] = [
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
    {
      $facet: {
        rows: [{ $skip: skipFor(query) }, { $limit: query.limit }],
        totals: [{ $group: { _id: null, count: { $sum: 1 }, seconds: { $sum: '$totalSeconds' } } }],
      },
    },
  ];

  const [result] = await AttendanceSession.aggregate<AggregationResult>(pipeline);
  const totals = result?.totals[0] ?? { count: 0, seconds: 0 };

  const now = clock.now().getTime();
  const maxOpenMs = settings.maxSessionHours * 3_600_000;

  const data = (result?.rows ?? []).map((row): SummaryRowDTO => ({
    workDate: row._id.workDate,
    employee: toEmployeeRef(row.employee),
    sessions: row.sessions,
    totalSeconds: row.totalSeconds,
    firstCheckInAt: row.firstCheckInAt.toISOString(),
    lastCheckOutAt: row.lastCheckOutAt ? row.lastCheckOutAt.toISOString() : null,
    hasOpenSession: row.openSince !== null,
    exceedsMaxDuration: row.openSince !== null && now - row.openSince.getTime() > maxOpenMs,
  }));

  return {
    data,
    meta: {
      ...paginationMeta(query, totals.count),
      ...range,
      grandTotalSeconds: totals.seconds,
    },
  };
}
