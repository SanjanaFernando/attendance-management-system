import type { ApiClient } from '@/lib/api-client';
import type { AttendanceSessionDTO, PaginationMeta, Role, UserDTO, UserStatus } from '@/lib/types';

export interface EmployeeListQuery {
  search?: string;
  status?: UserStatus;
  role?: Role;
  department?: string;
  sort?: 'employeeCode' | '-employeeCode' | 'fullName' | '-fullName' | 'createdAt' | '-createdAt';
  page?: number;
  limit?: number;
}

/** POST /employees body (API spec §3.6). Optional fields are omitted when empty. */
export interface CreateEmployeeInput {
  employeeCode: string;
  fullName: string;
  email: string;
  password: string;
  role: Role;
  department?: string;
  designation?: string;
  phone?: string;
  joinedOn?: string;
}

/** PATCH /employees/:id body (API spec §3.8). `null` clears an optional field. */
export interface UpdateEmployeeInput {
  fullName?: string;
  email?: string;
  role?: Role;
  department?: string | null;
  designation?: string | null;
  phone?: string | null;
  joinedOn?: string | null;
}

export interface DeactivationResult {
  employee: UserDTO;
  closedSession: AttendanceSessionDTO | null;
}

export const listEmployees = (api: ApiClient, query: EmployeeListQuery, signal?: AbortSignal) =>
  api.get<UserDTO[], PaginationMeta>('/employees', { query: { ...query }, signal });

export const getEmployee = async (api: ApiClient, id: string, signal?: AbortSignal) =>
  (await api.get<UserDTO>(`/employees/${encodeURIComponent(id)}`, { signal })).data;

export const createEmployee = async (api: ApiClient, body: CreateEmployeeInput) =>
  (await api.post<UserDTO>('/employees', { body })).data;

export const updateEmployee = async (api: ApiClient, id: string, body: UpdateEmployeeInput) =>
  (await api.patch<UserDTO>(`/employees/${encodeURIComponent(id)}`, { body })).data;

export const deactivateEmployee = async (api: ApiClient, id: string) =>
  (await api.post<DeactivationResult>(`/employees/${encodeURIComponent(id)}/deactivate`)).data;

export const reactivateEmployee = async (api: ApiClient, id: string) =>
  (await api.post<UserDTO>(`/employees/${encodeURIComponent(id)}/reactivate`)).data;

/** 204 No Content. The employee's sessions are revoked (API spec §3.11). */
export const resetEmployeePassword = async (api: ApiClient, id: string, newPassword: string) => {
  await api.post<undefined>(`/employees/${encodeURIComponent(id)}/reset-password`, {
    body: { newPassword },
  });
};
