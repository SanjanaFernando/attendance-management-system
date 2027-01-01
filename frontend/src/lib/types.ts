/**
 * API contract types, copied from docs/04-api-specification.md §2.5 (ADR-001: no shared package).
 * Keep in sync with the backend mappers; the backend's integration tests pin the server side.
 */

export type Role = 'ADMIN' | 'EMPLOYEE';
export type UserStatus = 'ACTIVE' | 'INACTIVE';

export interface UserDTO {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  role: Role;
  status: UserStatus;
  /** Must replace an admin-set temporary password before using the app (the API enforces it). */
  mustChangePassword: boolean;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedOn: string | null;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeRefDTO {
  id: string;
  employeeCode: string;
  fullName: string;
  status: UserStatus;
}

export type SessionStatus = 'OPEN' | 'CLOSED';
export type CloseReason = 'EMPLOYEE' | 'ADMIN' | 'DEACTIVATION';

export interface AttendanceSessionDTO {
  id: string;
  employeeId: string;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  status: SessionStatus;
  durationSeconds: number | null;
  closeReason: CloseReason | null;
}

export interface AdminAttendanceSessionDTO extends AttendanceSessionDTO {
  employee: EmployeeRefDTO;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** PATCH /auth/me/password (API spec §3.4). */
export interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface LoginResponse extends TokenResponse {
  user: UserDTO;
}

/** Error codes from API spec §2.4, plus two produced by the client itself. */
export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_CURRENT_PASSWORD'
  | 'FORBIDDEN'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DUPLICATE_EMAIL'
  | 'DUPLICATE_EMPLOYEE_CODE'
  | 'ALREADY_CHECKED_IN'
  | 'NO_OPEN_SESSION'
  | 'ALREADY_INACTIVE'
  | 'ALREADY_ACTIVE'
  | 'CANNOT_MODIFY_SELF'
  | 'LAST_ADMIN'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  /** Client-side: the request never got a response (server down, offline, CORS). */
  | 'NETWORK_ERROR'
  /** Client-side: the response was not the API's JSON envelope (e.g. a proxy error page). */
  | 'BAD_RESPONSE';

export interface ValidationIssue {
  path: string;
  message: string;
}
