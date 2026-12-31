import { type HydratedDocument, model, Schema, type Types } from 'mongoose';
import { durationSeconds } from '../../lib/time.js';

export const SESSION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Who closed a session: the employee (check-out), an admin (force-close) or deactivation (BR-10). */
export const CLOSE_REASONS = ['EMPLOYEE', 'ADMIN', 'DEACTIVATION'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

/** Index names are part of the code contract: src/db/errors.ts maps the unique one to ALREADY_CHECKED_IN. */
export const ATTENDANCE_INDEX = {
  openSessionPerEmployee: 'uniq_open_session_per_employee',
  employeeHistory: 'employee_workdate_checkin',
  dateRange: 'workdate_checkin',
} as const;

export interface AttendanceSessionAttrs {
  employeeId: Types.ObjectId;
  /** "YYYY-MM-DD" of checkInAt in APP_TIMEZONE (ADR-006). */
  workDate: string;
  checkInAt: Date;
  checkOutAt: Date | null;
  status: SessionStatus;
  durationSeconds: number | null;
  closeReason: CloseReason | null;
  closedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AttendanceSessionDocument = HydratedDocument<AttendanceSessionAttrs>;

const sessionSchema = new Schema<AttendanceSessionAttrs>(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    workDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
    checkInAt: { type: Date, required: true, immutable: true },
    checkOutAt: { type: Date, default: null },
    status: { type: String, enum: SESSION_STATUSES, required: true },
    durationSeconds: { type: Number, min: 0, default: null },
    closeReason: { type: String, enum: [...CLOSE_REASONS, null], default: null },
    closedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'attendance_sessions', timestamps: true, strict: 'throw' },
);

/**
 * Keeps every saved session internally consistent, so reports can trust the fields:
 * - OPEN: no checkOutAt, durationSeconds, closeReason or closedBy
 * - CLOSED: checkOutAt ≥ checkInAt, durationSeconds = whole seconds between them, closeReason set
 * Note: runs on create/save. The atomic check-out update (T10) sets these fields together itself.
 */
sessionSchema.pre('validate', function () {
  if (this.status === 'OPEN') {
    for (const path of ['checkOutAt', 'durationSeconds', 'closeReason', 'closedBy'] as const) {
      if (this[path] !== null && this[path] !== undefined) {
        this.invalidate(path, `must be empty while the session is OPEN`);
      }
    }
    return;
  }

  if (!this.checkOutAt) {
    this.invalidate('checkOutAt', 'is required when the session is CLOSED');
    return;
  }
  if (this.checkInAt && this.checkOutAt < this.checkInAt) {
    this.invalidate('checkOutAt', 'must not be before checkInAt');
    return;
  }
  if (!this.closeReason) {
    this.invalidate('closeReason', 'is required when the session is CLOSED');
  }
  if (this.checkInAt && this.durationSeconds !== durationSeconds(this.checkInAt, this.checkOutAt)) {
    this.invalidate('durationSeconds', 'must equal the seconds between checkInAt and checkOutAt');
  }
});

// ADR-003: at most one OPEN session per employee, guaranteed by MongoDB even under concurrent check-ins.
sessionSchema.index(
  { employeeId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'OPEN' },
    name: ATTENDANCE_INDEX.openSessionPerEmployee,
  },
);
// Own history and per-employee reports: equality on employeeId, then range + sort on workDate.
sessionSchema.index(
  { employeeId: 1, workDate: -1, checkInAt: -1 },
  { name: ATTENDANCE_INDEX.employeeHistory },
);
// Admin lists and summaries across all employees by date range.
sessionSchema.index({ workDate: -1, checkInAt: -1 }, { name: ATTENDANCE_INDEX.dateRange });

export const AttendanceSession = model<AttendanceSessionAttrs>('AttendanceSession', sessionSchema);
