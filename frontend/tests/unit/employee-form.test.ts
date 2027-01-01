import { describe, expect, it } from 'vitest';
import {
  EMPTY_FORM,
  formFromEmployee,
  toCreateInput,
  toUpdateInput,
  validateEmployeeForm,
} from '@/features/employees/employee-form';
import { ApiError } from '@/lib/api-client';
import { fieldErrors } from '@/lib/field-errors';
import type { UserDTO } from '@/lib/types';

const employee: UserDTO = {
  id: 'e1',
  employeeCode: 'LT-0042',
  fullName: 'Asha Rao',
  email: 'asha@lesstaxi.test',
  role: 'EMPLOYEE',
  status: 'ACTIVE',
  mustChangePassword: false,
  department: 'Ops',
  designation: null,
  phone: null,
  joinedOn: '2026-03-01',
  lastLoginAt: null,
  deactivatedAt: null,
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
};

const valid = {
  ...EMPTY_FORM,
  employeeCode: 'LT-0042',
  fullName: 'Asha Rao',
  email: 'asha@lesstaxi.test',
  password: 'Temp-pass-123',
};

describe('validateEmployeeForm', () => {
  it('accepts a valid create form', () => {
    expect(validateEmployeeForm(valid, 'create')).toEqual({});
  });

  it.each([
    ['employeeCode', { employeeCode: 'a b' }],
    ['employeeCode', { employeeCode: 'AB' }],
    ['fullName', { fullName: 'A' }],
    ['email', { email: 'not-an-email' }],
    ['password', { password: 'short1' }],
    ['password', { password: 'no-digits-here' }],
    ['password', { password: '12345678' }],
    ['password', { password: 'a1' + '€'.repeat(30) }],
    ['phone', { phone: 'call me' }],
  ])('flags %s (%j)', (field, patch) => {
    expect(validateEmployeeForm({ ...valid, ...patch }, 'create')).toHaveProperty(field);
  });

  it('does not check the code or password when editing', () => {
    expect(validateEmployeeForm({ ...valid, employeeCode: '', password: '' }, 'edit')).toEqual({});
  });
});

describe('toCreateInput', () => {
  it('trims values and leaves out empty optional fields', () => {
    expect(
      toCreateInput({ ...valid, fullName: '  Asha Rao ', department: '  ', designation: ' Lead ' }),
    ).toEqual({
      employeeCode: 'LT-0042',
      fullName: 'Asha Rao',
      email: 'asha@lesstaxi.test',
      password: 'Temp-pass-123',
      role: 'EMPLOYEE',
      designation: 'Lead',
    });
  });

  it('never trims the password', () => {
    expect(toCreateInput({ ...valid, password: ' Pass word1 ' }).password).toBe(' Pass word1 ');
  });
});

describe('toUpdateInput', () => {
  it('sends nothing when nothing changed', () => {
    expect(toUpdateInput(employee, formFromEmployee(employee))).toEqual({});
  });

  it('sends only changed fields, comparing emails case-insensitively', () => {
    const form = {
      ...formFromEmployee(employee),
      email: 'ASHA@lesstaxi.test',
      designation: 'Lead',
    };
    expect(toUpdateInput(employee, form)).toEqual({ designation: 'Lead' });
  });

  it('sends null to clear an optional field', () => {
    const form = { ...formFromEmployee(employee), department: '', joinedOn: '' };
    expect(toUpdateInput(employee, form)).toEqual({ department: null, joinedOn: null });
  });

  it('sends role changes', () => {
    expect(toUpdateInput(employee, { ...formFromEmployee(employee), role: 'ADMIN' })).toEqual({
      role: 'ADMIN',
    });
  });
});

describe('fieldErrors', () => {
  it('maps validation details to fields', () => {
    const err = new ApiError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: [
        { path: 'body.email', message: 'must be a valid email address' },
        { path: 'body.password', message: 'must contain at least one digit' },
        { path: 'body.password', message: 'second issue is ignored' },
      ],
    });
    expect(fieldErrors(err)).toEqual({
      email: 'Must be a valid email address.',
      password: 'Must contain at least one digit.',
    });
  });

  it('attaches duplicate conflicts to their field', () => {
    const dup = (code: 'DUPLICATE_EMAIL' | 'DUPLICATE_EMPLOYEE_CODE') =>
      new ApiError({ status: 409, code, message: 'x' });
    expect(fieldErrors(dup('DUPLICATE_EMAIL'))).toHaveProperty('email');
    expect(fieldErrors(dup('DUPLICATE_EMPLOYEE_CODE'))).toHaveProperty('employeeCode');
  });

  it('returns nothing for errors that are not about a field', () => {
    expect(
      fieldErrors(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'x' })),
    ).toEqual({});
    expect(fieldErrors(new Error('x'))).toEqual({});
  });
});
