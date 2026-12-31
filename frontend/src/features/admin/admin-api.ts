import type { ApiClient } from '@/lib/api-client';
import type {
  AdminAttendanceSessionDTO,
  EmployeeRefDTO,
  PaginationMeta,
  SessionStatus,
} from '@/lib/types';
import type { SessionListMeta } from '@/features/attendance/attendance-api';

export interface AdminSessionsQuery {
  employeeId?: string;
  from?: string;
  to?: string;
  status?: SessionStatus;
  page?: number;
  limit?: number;
}

/** GET /attendance (admin, API spec §3.16). */
export const listAllSessions = (api: ApiClient, query: AdminSessionsQuery, signal?: AbortSignal) =>
  api.get<AdminAttendanceSessionDTO[], SessionListMeta>('/attendance', {
    query: { ...query },
    signal,
  });

export interface SummaryQuery {
  from: string;
  to: string;
  employeeId?: string;
  department?: string;
  page?: number;
  limit?: number;
}

/** One row of GET /reports/attendance-summary (API spec §3.18). */
export interface SummaryRow {
  workDate: string;
  employee: EmployeeRefDTO;
  sessions: number;
  totalSeconds: number;
  firstCheckInAt: string;
  lastCheckOutAt: string | null;
  hasOpenSession: boolean;
  exceedsMaxDuration: boolean;
}

export type SummaryMeta = PaginationMeta & { from: string; to: string; grandTotalSeconds: number };

export const getAttendanceSummary = (api: ApiClient, query: SummaryQuery, signal?: AbortSignal) =>
  api.get<SummaryRow[], SummaryMeta>('/reports/attendance-summary', {
    query: { ...query },
    signal,
  });
