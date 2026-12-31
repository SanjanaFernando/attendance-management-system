import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { AttendanceSession } from '../../../src/modules/attendance/attendance.model.js';
import { closeOpenSession } from '../../../src/modules/attendance/attendance.service.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createSession, createUser } from '../../helpers/factories.js';

useTestDatabase();

const at = (iso: string) => new Date(iso);

describe('closeOpenSession', () => {
  it('closes by employee with the given reason, time and actor', async () => {
    const { user } = await createUser();
    const adminId = new Types.ObjectId();
    await createSession({
      employeeId: user._id,
      status: 'OPEN',
      checkInAt: at('2026-03-02T03:00:00.000Z'),
    });

    const closed = await closeOpenSession(
      { employeeId: user._id },
      { reason: 'ADMIN', closedBy: adminId, now: at('2026-03-02T05:00:30.900Z') },
    );

    expect(closed).toMatchObject({
      status: 'CLOSED',
      checkOutAt: at('2026-03-02T05:00:30.900Z'),
      durationSeconds: 7230,
      closeReason: 'ADMIN',
    });
    expect(closed?.closedBy?.toString()).toBe(adminId.toString());
  });

  it('closes by session id', async () => {
    const { user } = await createUser();
    const session = await createSession({ employeeId: user._id, status: 'OPEN' });
    const closed = await closeOpenSession(
      { sessionId: session._id },
      { reason: 'DEACTIVATION', closedBy: null },
    );
    expect(closed?._id.toString()).toBe(session._id.toString());
    expect(closed?.closedBy).toBeNull();
  });

  it('returns null and changes nothing when no session is open', async () => {
    const { user } = await createUser();
    const done = await createSession({ employeeId: user._id, status: 'CLOSED' });

    expect(
      await closeOpenSession({ employeeId: user._id }, { reason: 'EMPLOYEE', closedBy: user._id }),
    ).toBeNull();
    expect(
      await closeOpenSession({ sessionId: done._id }, { reason: 'ADMIN', closedBy: null }),
    ).toBeNull();
    const reloaded = await AttendanceSession.findById(done._id).orFail();
    expect(reloaded.closeReason).toBe('EMPLOYEE');
  });

  it('never ends a session before it began (regression: check-out racing check-in)', async () => {
    // A check-out read the clock at 09:59:59.995, but its update landed after a check-in at 10:00:00.000.
    const { user } = await createUser();
    await createSession({
      employeeId: user._id,
      status: 'OPEN',
      checkInAt: at('2026-03-02T10:00:00.000Z'),
    });

    const closed = await closeOpenSession(
      { employeeId: user._id },
      { reason: 'EMPLOYEE', closedBy: user._id, now: at('2026-03-02T09:59:59.995Z') },
    );

    expect(closed?.checkOutAt).toEqual(at('2026-03-02T10:00:00.000Z'));
    expect(closed?.durationSeconds).toBe(0);
  });
});
