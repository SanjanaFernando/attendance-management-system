import type { ApiClient } from '@/lib/api-client';
import type { AttendanceSessionDTO, PaginationMeta, SessionStatus } from '@/lib/types';

/** GET /attendance/me/current (API spec §3.14). */
export interface CurrentAttendance {
  openSession: AttendanceSessionDTO | null;
  today: { workDate: string; sessions: number; totalSeconds: number };
}

/** List meta for attendance lists: pagination plus the resolved date range (API spec §3.15). */
export type SessionListMeta = PaginationMeta & { from: string; to: string };

export interface MySessionsQuery {
  from?: string;
  to?: string;
  status?: SessionStatus;
  page?: number;
  limit?: number;
}

export const getCurrentAttendance = async (api: ApiClient, signal?: AbortSignal) =>
  (await api.get<CurrentAttendance>('/attendance/me/current', { signal })).data;

export const getMySessions = (api: ApiClient, query: MySessionsQuery, signal?: AbortSignal) =>
  api.get<AttendanceSessionDTO[], SessionListMeta>('/attendance/me', {
    query: { ...query },
    signal,
  });

export const checkIn = async (api: ApiClient) =>
  (await api.post<AttendanceSessionDTO>('/attendance/check-in')).data;

export const checkOut = async (api: ApiClient) =>
  (await api.post<AttendanceSessionDTO>('/attendance/check-out')).data;
