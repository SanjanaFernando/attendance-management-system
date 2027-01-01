import type { Types } from 'mongoose';
import type { Role, UserAttrs, UserStatus } from './user.model.js';

/** Public representation of a user (docs/04-api-specification.md §2.5). */
export interface UserDTO {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  role: Role;
  status: UserStatus;
  /** The user must replace an admin-set temporary password before using the app. */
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

/** Minimal employee reference embedded in admin attendance rows and reports (API spec §2.5). */
export interface EmployeeRefDTO {
  id: string;
  employeeCode: string;
  fullName: string;
  status: UserStatus;
}

export function toEmployeeRef(user: {
  _id: Types.ObjectId;
  employeeCode: string;
  fullName: string;
  status: UserStatus;
}): EmployeeRefDTO {
  return {
    id: user._id.toString(),
    employeeCode: user.employeeCode,
    fullName: user.fullName,
    status: user.status,
  };
}

/** Anything with the user fields: a hydrated document or a lean object. */
export type UserRecord = Omit<UserAttrs, 'passwordHash' | 'tokenVersion'> & {
  _id: Types.ObjectId;
};

const isoOrNull = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

/** `joinedOn` is a calendar date, stored at 00:00 UTC. */
const dateOnlyOrNull = (d: Date | null | undefined): string | null =>
  d ? d.toISOString().slice(0, 10) : null;

/**
 * Whitelists the fields that may be sent to clients. Building a new object (instead of deleting
 * fields) means a field added to the model later is not exposed until it is added here.
 */
export function toUserDTO(user: UserRecord): UserDTO {
  return {
    id: user._id.toString(),
    employeeCode: user.employeeCode,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    status: user.status,
    // Documents created before the field existed have no value: they were never given a temporary one.
    mustChangePassword: user.mustChangePassword ?? false,
    department: user.department ?? null,
    designation: user.designation ?? null,
    phone: user.phone ?? null,
    joinedOn: dateOnlyOrNull(user.joinedOn),
    lastLoginAt: isoOrNull(user.lastLoginAt),
    deactivatedAt: isoOrNull(user.deactivatedAt),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
