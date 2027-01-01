import { type QueryFilter, type SortOrder, Types } from 'mongoose';
import { isDuplicateKeyError } from '../../db/errors.js';
import { clock } from '../../lib/clock.js';
import { type DateRange, resolveDateRange } from '../../lib/date-range.js';
import { AppError } from '../../lib/errors.js';
import { type PaginationMeta, paginationMeta, skipFor } from '../../lib/pagination.js';
import { toWorkDate } from '../../lib/time.js';
import { type EmployeeRefDTO, toEmployeeRef } from '../users/user.mapper.js';
import { User } from '../users/user.model.js';
import type { ListSessionsQuery, MyHistoryQuery } from './attendance.schemas.js';
import { type AttendanceSessionDTO, toSessionDTO } from './attendance.mapper.js';
import {
  ATTENDANCE_INDEX,
  AttendanceSession,
  type AttendanceSessionAttrs,
  type AttendanceSessionDocument,
  type CloseReason,
} from './attendance.model.js';

export interface AttendanceSettings {
  /** APP_TIMEZONE: defines the work date (ADR-006). */
  timeZone: string;
}

export interface CurrentAttendance {
  openSession: AttendanceSessionDTO | null;
  today: { workDate: string; sessions: number; totalSeconds: number };
}

const oid = (id: string) => new Types.ObjectId(id);

/**
 * Atomically closes the matching OPEN session, if any (BR-09, BR-10, EC-04).
 * One pipeline update sets status, checkOutAt and durationSeconds together, computing the duration from
 * the stored checkInAt inside MongoDB, so there is no read-modify-write race and concurrent callers
 * close a session at most once. Returns null when nothing was open.
 * Shared by check-out, admin force-close (T23) and deactivation (T11).
 *
 * checkOutAt is never earlier than checkInAt: a check-out that read the clock just before a concurrent
 * check-in, but whose update ran after the insert, would otherwise end the session before it began.
 * Such a race now yields a valid zero-length session (EC-07). Found by the concurrency tests.
 */
export async function closeOpenSession(
  filter: { employeeId: Types.ObjectId } | { sessionId: Types.ObjectId },
  close: { reason: CloseReason; closedBy: Types.ObjectId | null; now?: Date },
): Promise<AttendanceSessionDocument | null> {
  const now = close.now ?? clock.now();
  const match =
    'sessionId' in filter
      ? { _id: filter.sessionId, status: 'OPEN' as const }
      : { employeeId: filter.employeeId, status: 'OPEN' as const };

  return AttendanceSession.findOneAndUpdate(
    match,
    [
      {
        $set: {
          status: 'CLOSED',
          checkOutAt: { $max: [now, '$checkInAt'] },
          closeReason: close.reason,
          closedBy: close.closedBy,
        },
      },
      // Second stage sees the checkOutAt set above; the result is whole seconds and never negative.
      {
        $set: {
          durationSeconds: {
            $floor: { $divide: [{ $subtract: ['$checkOutAt', '$checkInAt'] }, 1000] },
          },
        },
      },
    ],
    // Mongoose 9 only accepts pipeline updates when explicitly requested.
    { returnDocument: 'after', updatePipeline: true },
  );
}

/**
 * Starts a session at server time (FR-ATT-01, BR-07). The insert itself is the check: the partial unique
 * index admits only one OPEN session per employee, so concurrent check-ins cannot create two (ADR-003).
 */
export async function checkIn(
  userId: string,
  settings: AttendanceSettings,
): Promise<AttendanceSessionDTO> {
  const employeeId = oid(userId);
  const now = clock.now();

  let session: AttendanceSessionDocument;
  try {
    session = await AttendanceSession.create({
      employeeId,
      status: 'OPEN',
      checkInAt: now,
      workDate: toWorkDate(now, settings.timeZone),
    });
  } catch (err) {
    if (isDuplicateKeyError(err, ATTENDANCE_INDEX.openSessionPerEmployee)) {
      const open = await AttendanceSession.findOne({ employeeId, status: 'OPEN' });
      throw new AppError(
        'ALREADY_CHECKED_IN',
        undefined,
        open ? { openSession: toSessionDTO(open) } : undefined,
        { cause: err },
      );
    }
    throw err;
  }

  // Race guard (testing strategy §6.6): the user may have been deactivated after authenticate() ran
  // but before the insert landed. Deactivation sets INACTIVE *before* closing sessions, so either it
  // closes this session, or this read sees INACTIVE and closes it here. An inactive user is never left
  // with an open session.
  const user = await User.findById(employeeId).select('status deactivatedBy').lean();
  if (!user || user.status !== 'ACTIVE') {
    await closeOpenSession(
      { sessionId: session._id },
      { reason: 'DEACTIVATION', closedBy: user?.deactivatedBy ?? null },
    );
    throw new AppError('UNAUTHENTICATED');
  }

  return toSessionDTO(session);
}

/** Closes the caller's own open session at server time (FR-ATT-02). */
export async function checkOut(userId: string): Promise<AttendanceSessionDTO> {
  const employeeId = oid(userId);
  const session = await closeOpenSession(
    { employeeId },
    { reason: 'EMPLOYEE', closedBy: employeeId },
  );
  if (!session) throw new AppError('NO_OPEN_SESSION');
  return toSessionDTO(session);
}

/**
 * The caller's open session (which may have started on an earlier day, EC-08) and a summary of today's
 * work date. `today.totalSeconds` counts closed sessions only; the UI adds the open session's live time.
 */
export async function getCurrentAttendance(
  userId: string,
  settings: AttendanceSettings,
): Promise<CurrentAttendance> {
  const employeeId = oid(userId);
  const workDate = toWorkDate(clock.now(), settings.timeZone);

  const [openSession, todayRows] = await Promise.all([
    AttendanceSession.findOne({ employeeId, status: 'OPEN' }),
    AttendanceSession.aggregate<{ sessions: number; totalSeconds: number }>([
      { $match: { employeeId, workDate } },
      {
        $group: {
          _id: null,
          sessions: { $sum: 1 },
          totalSeconds: { $sum: { $ifNull: ['$durationSeconds', 0] } },
        },
      },
    ]),
  ]);

  const today = todayRows[0];
  return {
    openSession: openSession ? toSessionDTO(openSession) : null,
    today: { workDate, sessions: today?.sessions ?? 0, totalSeconds: today?.totalSeconds ?? 0 },
  };
}

export type SessionListMeta = PaginationMeta & DateRange;

export interface AdminAttendanceSessionDTO extends AttendanceSessionDTO {
  employee: EmployeeRefDTO;
}

/** Newest first; _id breaks ties so page boundaries are stable. Matches the history indexes. */
const NEWEST_FIRST: Record<string, SortOrder> = { workDate: -1, checkInAt: -1, _id: -1 };

async function findSessionPage(
  filter: QueryFilter<AttendanceSessionAttrs>,
  query: { page: number; limit: number },
) {
  const [sessions, total] = await Promise.all([
    AttendanceSession.find(filter).sort(NEWEST_FIRST).skip(skipFor(query)).limit(query.limit),
    AttendanceSession.countDocuments(filter),
  ]);
  return { sessions, total };
}

function rangeFilter(
  range: DateRange,
  status: ListSessionsQuery['status'],
): QueryFilter<AttendanceSessionAttrs> {
  return {
    workDate: { $gte: range.from, $lte: range.to },
    ...(status ? { status } : {}),
  };
}

/**
 * The caller's own sessions (FR-ATT-05). The employee is always the token's subject, never a parameter,
 * so one employee can never read another's attendance (T1).
 */
export async function listMySessions(
  userId: string,
  query: MyHistoryQuery,
  settings: AttendanceSettings,
): Promise<{ data: AttendanceSessionDTO[]; meta: SessionListMeta }> {
  const range = resolveDateRange(query, toWorkDate(clock.now(), settings.timeZone));
  const filter = { employeeId: oid(userId), ...rangeFilter(range, query.status) };

  const { sessions, total } = await findSessionPage(filter, query);
  return {
    data: sessions.map(toSessionDTO),
    meta: { ...paginationMeta(query, total), ...range },
  };
}

/**
 * All employees' sessions, optionally for one employee (FR-ATT-06, admin only). Each row carries a
 * minimal employee reference, loaded with one query per page rather than one per row.
 * Deactivated employees' sessions are included (history is preserved, BR-05).
 */
export async function listSessions(
  query: ListSessionsQuery,
  settings: AttendanceSettings,
): Promise<{ data: AdminAttendanceSessionDTO[]; meta: SessionListMeta }> {
  const range = resolveDateRange(query, toWorkDate(clock.now(), settings.timeZone));
  const filter = {
    ...(query.employeeId ? { employeeId: oid(query.employeeId) } : {}),
    ...rangeFilter(range, query.status),
  };

  const { sessions, total } = await findSessionPage(filter, query);

  const employeeIds = [...new Set(sessions.map((s) => s.employeeId.toString()))].map(oid);
  const employees = await User.find({ _id: { $in: employeeIds } })
    .select('employeeCode fullName status')
    .lean();
  const refs = new Map(employees.map((e) => [e._id.toString(), toEmployeeRef(e)]));

  const data = sessions.map((session) => {
    const ref = refs.get(session.employeeId.toString());
    if (!ref) {
      // Users are never deleted (BR-05), so this indicates corrupted data.
      throw new Error(`Session ${session._id.toString()} references a missing employee`);
    }
    return { ...toSessionDTO(session), employee: ref };
  });

  return { data, meta: { ...paginationMeta(query, total), ...range } };
}

/** The minimal employee reference for a session's owner. Users are never deleted (BR-05). */
async function employeeRefFor(employeeId: Types.ObjectId): Promise<EmployeeRefDTO> {
  const employee = await User.findById(employeeId).select('employeeCode fullName status').lean();
  if (!employee) throw new Error(`Session owner ${employeeId.toString()} is missing`);
  return toEmployeeRef(employee);
}

/**
 * An admin closes someone's open session, typically a forgotten check-out (FR-ATT-07, EC-08). The close
 * time is the server time, never a client value (A-06), and the session is marked closeReason ADMIN with
 * closedBy = the admin. Uses the same atomic close as check-out, so it cannot race a concurrent check-out
 * into closing twice: whichever lands second sees no open session.
 */
export async function forceCloseSession(
  sessionId: string,
  actor: { userId: string },
): Promise<AdminAttendanceSessionDTO> {
  const closed = await closeOpenSession(
    { sessionId: oid(sessionId) },
    { reason: 'ADMIN', closedBy: oid(actor.userId) },
  );
  if (!closed) {
    const exists = await AttendanceSession.exists({ _id: oid(sessionId) });
    throw exists
      ? new AppError('NO_OPEN_SESSION', 'This session is already closed')
      : new AppError('NOT_FOUND', 'Attendance session not found');
  }
  return { ...toSessionDTO(closed), employee: await employeeRefFor(closed.employeeId) };
}
