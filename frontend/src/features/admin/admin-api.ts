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

/** GET /reports/attendance-summary/export: the whole range as CSV, with the same filters. */
export const downloadSummaryCsv = (
  api: ApiClient,
  query: Pick<SummaryQuery, 'from' | 'to' | 'employeeId' | 'department'>,
) =>
  api.download('/reports/attendance-summary/export', { query: { ...query }, accept: 'text/csv' });

/** GET /reports/today (API spec §3.19). */
export interface TodayOverview {
  workDate: string;
  activeEmployees: number;
  attendedToday: number;
  /** Every open session, oldest first, including forgotten ones from earlier days. */
  currentlyCheckedIn: {
    employee: EmployeeRefDTO;
    sessionId: string;
    checkInAt: string;
    exceedsMaxDuration: boolean;
  }[];
}

export const getTodayOverview = async (api: ApiClient, signal?: AbortSignal) =>
  (await api.get<TodayOverview>('/reports/today', { signal })).data;

/** POST /attendance/:sessionId/force-close (API spec §3.17). Closed at server time. */
export const forceCloseSession = async (api: ApiClient, sessionId: string) =>
  (
    await api.post<AdminAttendanceSessionDTO>(
      `/attendance/${encodeURIComponent(sessionId)}/force-close`,
    )
  ).data;
