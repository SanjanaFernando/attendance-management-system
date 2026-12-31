import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  type SessionRecord,
  toSessionDTO,
} from '../../../src/modules/attendance/attendance.mapper.js';

const sessionId = new Types.ObjectId('6660aa2ab3c4d5e6f7a8b9f3');
const employeeId = new Types.ObjectId('665f1c2ab3c4d5e6f7a8b9a1');

const base: SessionRecord = {
  _id: sessionId,
  employeeId,
  workDate: '2026-03-02',
  checkInAt: new Date('2026-03-02T03:32:00.000Z'),
  checkOutAt: null,
  status: 'OPEN',
  durationSeconds: null,
  closeReason: null,
  closedBy: null,
  createdAt: new Date('2026-03-02T03:32:00.000Z'),
  updatedAt: new Date('2026-03-02T03:32:00.000Z'),
};

describe('toSessionDTO', () => {
  it('maps an open session', () => {
    expect(toSessionDTO(base)).toEqual({
      id: '6660aa2ab3c4d5e6f7a8b9f3',
      employeeId: '665f1c2ab3c4d5e6f7a8b9a1',
      workDate: '2026-03-02',
      checkInAt: '2026-03-02T03:32:00.000Z',
      checkOutAt: null,
      status: 'OPEN',
      durationSeconds: null,
      closeReason: null,
    });
  });

  it('maps a closed session', () => {
    const dto = toSessionDTO({
      ...base,
      status: 'CLOSED',
      checkOutAt: new Date('2026-03-02T07:30:15.000Z'),
      durationSeconds: 14_295,
      closeReason: 'EMPLOYEE',
      closedBy: employeeId,
    });
    expect(dto).toMatchObject({
      status: 'CLOSED',
      checkOutAt: '2026-03-02T07:30:15.000Z',
      durationSeconds: 14_295,
      closeReason: 'EMPLOYEE',
    });
  });

  it('outputs exactly the DTO keys (closedBy, timestamps and _id stay internal)', () => {
    expect(Object.keys(toSessionDTO(base)).sort()).toEqual(
      [
        'id',
        'employeeId',
        'workDate',
        'checkInAt',
        'checkOutAt',
        'status',
        'durationSeconds',
        'closeReason',
      ].sort(),
    );
  });
});
