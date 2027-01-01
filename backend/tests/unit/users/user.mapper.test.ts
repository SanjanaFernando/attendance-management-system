import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { toUserDTO, type UserRecord } from '../../../src/modules/users/user.mapper.js';

const id = new Types.ObjectId('665f1c2ab3c4d5e6f7a8b9c0');

function record(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    _id: id,
    employeeCode: 'LT-0042',
    email: 'asha.rao@lesstaxi.test',
    fullName: 'Asha Rao',
    role: 'EMPLOYEE',
    status: 'ACTIVE',
    mustChangePassword: false,
    department: 'Operations',
    designation: 'Dispatcher',
    phone: '+91 98765 43210',
    joinedOn: new Date('2026-03-01T00:00:00.000Z'),
    lastLoginAt: new Date('2026-03-02T03:31:10.120Z'),
    deactivatedAt: null,
    deactivatedBy: null,
    createdAt: new Date('2026-03-01T09:00:00.000Z'),
    updatedAt: new Date('2026-03-02T03:31:10.120Z'),
    ...overrides,
  };
}

describe('toUserDTO', () => {
  it('maps every public field with API formats', () => {
    expect(toUserDTO(record())).toEqual({
      id: '665f1c2ab3c4d5e6f7a8b9c0',
      employeeCode: 'LT-0042',
      fullName: 'Asha Rao',
      email: 'asha.rao@lesstaxi.test',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      mustChangePassword: false,
      department: 'Operations',
      designation: 'Dispatcher',
      phone: '+91 98765 43210',
      joinedOn: '2026-03-01',
      lastLoginAt: '2026-03-02T03:31:10.120Z',
      deactivatedAt: null,
      createdAt: '2026-03-01T09:00:00.000Z',
      updatedAt: '2026-03-02T03:31:10.120Z',
    });
  });

  it('outputs exactly the UserDTO keys (no _id, __v, passwordHash, tokenVersion, deactivatedBy)', () => {
    const leaky = {
      ...record(),
      __v: 0,
      passwordHash: '$2b$12$secret',
      tokenVersion: 3,
    } as UserRecord;

    expect(Object.keys(toUserDTO(leaky)).sort()).toEqual(
      [
        'id',
        'employeeCode',
        'fullName',
        'email',
        'role',
        'status',
        'mustChangePassword',
        'department',
        'designation',
        'phone',
        'joinedOn',
        'lastLoginAt',
        'deactivatedAt',
        'createdAt',
        'updatedAt',
      ].sort(),
    );
    expect(JSON.stringify(toUserDTO(leaky))).not.toMatch(/passwordHash|tokenVersion|\$2b\$/);
  });

  it('maps mustChangePassword, and treats a missing value (older documents) as false', () => {
    expect(toUserDTO(record({ mustChangePassword: true })).mustChangePassword).toBe(true);
    const legacy = { ...record() } as Partial<UserRecord>;
    delete legacy.mustChangePassword;
    expect(toUserDTO(legacy as UserRecord).mustChangePassword).toBe(false);
  });

  it('maps missing optional values to null', () => {
    const dto = toUserDTO(
      record({
        department: null,
        designation: null,
        phone: null,
        joinedOn: null,
        lastLoginAt: null,
      }),
    );
    expect(dto).toMatchObject({
      department: null,
      designation: null,
      phone: null,
      joinedOn: null,
      lastLoginAt: null,
    });
  });

  it('formats deactivatedAt for inactive users', () => {
    const dto = toUserDTO(
      record({ status: 'INACTIVE', deactivatedAt: new Date('2026-04-01T10:00:00.000Z') }),
    );
    expect(dto.status).toBe('INACTIVE');
    expect(dto.deactivatedAt).toBe('2026-04-01T10:00:00.000Z');
  });
});
