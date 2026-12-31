import type { Role, UserDTO } from '@/lib/types';
import type { CreateEmployeeInput, UpdateEmployeeInput } from './employees-api';

/** Form state: everything is a string, as typed into inputs. */
export interface EmployeeFormValues {
  employeeCode: string;
  fullName: string;
  email: string;
  password: string;
  role: Role;
  department: string;
  designation: string;
  phone: string;
  joinedOn: string;
}

export const EMPTY_FORM: EmployeeFormValues = {
  employeeCode: '',
  fullName: '',
  email: '',
  password: '',
  role: 'EMPLOYEE',
  department: '',
  designation: '',
  phone: '',
  joinedOn: '',
};

export function formFromEmployee(e: UserDTO): EmployeeFormValues {
  return {
    employeeCode: e.employeeCode,
    fullName: e.fullName,
    email: e.email,
    password: '',
    role: e.role,
    department: e.department ?? '',
    designation: e.designation ?? '',
    phone: e.phone ?? '',
    joinedOn: e.joinedOn ?? '',
  };
}

const OPTIONAL = ['department', 'designation', 'phone', 'joinedOn'] as const;

/**
 * Client-side checks for immediate feedback. They mirror the API's rules (API spec §3.4, §3.6), but the
 * API stays the authority and its errors are shown on the same fields.
 */
export function validateEmployeeForm(
  v: EmployeeFormValues,
  mode: 'create' | 'edit',
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (mode === 'create' && !/^[A-Za-z0-9-]{3,20}$/.test(v.employeeCode.trim())) {
    errors.employeeCode = 'Use 3–20 letters, digits or hyphens, e.g. LT-0042.';
  }
  if (v.fullName.trim().length < 2)
    errors.fullName = 'Enter the full name (at least 2 characters).';
  if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) errors.email = 'Enter a valid email address.';
  if (mode === 'create') {
    const bytes = new TextEncoder().encode(v.password).length;
    if (
      v.password.length < 8 ||
      bytes > 72 ||
      !/\p{L}/u.test(v.password) ||
      !/\p{Nd}/u.test(v.password)
    ) {
      errors.password = 'Use 8–72 characters with at least one letter and one digit.';
    }
  }
  if (v.phone.trim() && !/^[0-9+\-() ]{1,20}$/.test(v.phone.trim())) {
    errors.phone = 'Use digits, spaces and + - ( ) only (max 20).';
  }
  return errors;
}

/** Body for POST /employees: trimmed, empty optional fields left out. */
export function toCreateInput(v: EmployeeFormValues): CreateEmployeeInput {
  const body: CreateEmployeeInput = {
    employeeCode: v.employeeCode.trim(),
    fullName: v.fullName.trim(),
    email: v.email.trim(),
    password: v.password,
    role: v.role,
  };
  for (const key of OPTIONAL) {
    const value = v[key].trim();
    if (value) body[key] = value;
  }
  return body;
}

/**
 * Body for PATCH /employees/:id with only the fields that changed. Clearing an optional field sends
 * `null` (API spec §3.8). Returns an empty object when nothing changed.
 */
export function toUpdateInput(original: UserDTO, v: EmployeeFormValues): UpdateEmployeeInput {
  const body: UpdateEmployeeInput = {};
  const fullName = v.fullName.trim();
  const email = v.email.trim().toLowerCase();
  if (fullName !== original.fullName) body.fullName = fullName;
  if (email !== original.email) body.email = email;
  if (v.role !== original.role) body.role = v.role;
  for (const key of OPTIONAL) {
    const value = v[key].trim() || null;
    if (value !== (original[key] ?? null)) body[key] = value;
  }
  return body;
}
