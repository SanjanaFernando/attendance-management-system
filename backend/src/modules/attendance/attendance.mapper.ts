import type { Types } from 'mongoose';
import type { AttendanceSessionAttrs, CloseReason, SessionStatus } from './attendance.model.js';

/** Public representation of a session (docs/04-api-specification.md §2.5). */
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

export type SessionRecord = AttendanceSessionAttrs & { _id: Types.ObjectId };

/** Whitelists public fields. `closedBy` is internal (admins see who closed it via closeReason). */
export function toSessionDTO(session: SessionRecord): AttendanceSessionDTO {
  return {
    id: session._id.toString(),
    employeeId: session.employeeId.toString(),
    workDate: session.workDate,
    checkInAt: session.checkInAt.toISOString(),
    checkOutAt: session.checkOutAt ? session.checkOutAt.toISOString() : null,
    status: session.status,
    durationSeconds: session.durationSeconds ?? null,
    closeReason: session.closeReason ?? null,
  };
}
