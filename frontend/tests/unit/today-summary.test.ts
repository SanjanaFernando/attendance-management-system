import { describe, expect, it } from 'vitest';
import type { CurrentAttendance } from '@/features/attendance/attendance-api';
import { summariseToday } from '@/features/attendance/today-summary';
import type { AttendanceSessionDTO } from '@/lib/types';

const openSession = (workDate: string, checkInAt: string): AttendanceSessionDTO => ({
  id: 's1',
  employeeId: 'e1',
  workDate,
  checkInAt,
  checkOutAt: null,
  status: 'OPEN',
  durationSeconds: null,
  closeReason: null,
});

const NOW = Date.parse('2026-03-02T06:00:00.000Z');

describe('summariseToday', () => {
  it('reports the server totals when checked out', () => {
    const current: CurrentAttendance = {
      openSession: null,
      today: { workDate: '2026-03-02', sessions: 2, totalSeconds: 5400 },
    };
    expect(summariseToday(current, NOW)).toEqual({
      workDate: '2026-03-02',
      sessions: 2,
      workedSeconds: 5400,
      openElapsedSeconds: null,
      openFromEarlierDay: false,
    });
  });

  it('adds the live time of a session opened today', () => {
    const current: CurrentAttendance = {
      openSession: openSession('2026-03-02', '2026-03-02T05:00:00.000Z'), // 1 h ago
      today: { workDate: '2026-03-02', sessions: 3, totalSeconds: 5400 },
    };
    expect(summariseToday(current, NOW)).toMatchObject({
      workedSeconds: 5400 + 3600,
      openElapsedSeconds: 3600,
      openFromEarlierDay: false,
    });
  });

  it("does not add yesterday's forgotten session to today's total, but flags it (EC-08)", () => {
    const current: CurrentAttendance = {
      openSession: openSession('2026-03-01', '2026-03-01T04:00:00.000Z'),
      today: { workDate: '2026-03-02', sessions: 0, totalSeconds: 0 },
    };
    expect(summariseToday(current, NOW)).toMatchObject({
      workedSeconds: 0,
      openElapsedSeconds: 26 * 3600,
      openFromEarlierDay: true,
    });
  });
});
