import { type QueryFilter, type SortOrder, Types } from 'mongoose';
import { clock } from '../../lib/clock.js';
import { AppError } from '../../lib/errors.js';
import { type AttendanceSessionDTO, toSessionDTO } from '../attendance/attendance.mapper.js';
import { closeOpenSession } from '../attendance/attendance.service.js';
import {
  type Pagination,
  type PaginationMeta,
  paginationMeta,
  skipFor,
} from '../../lib/pagination.js';
import { hashPassword } from '../../lib/password.js';
import { escapeRegex } from '../../lib/regex.js';
import { toUserDTO, type UserDTO } from './user.mapper.js';
import { User, type UserAttrs } from './user.model.js';
import type {
  CreateEmployeeInput,
  ListEmployeesQuery,
  UpdateEmployeeInput,
} from './users.schemas.js';

export interface Actor {
  userId: string;
}

const notFound = () => new AppError('NOT_FOUND', 'Employee not found');

export async function listEmployees(
  query: ListEmployeesQuery,
): Promise<{ data: UserDTO[]; meta: PaginationMeta }> {
  const filter: QueryFilter<UserAttrs> = {};
  if (query.status) filter.status = query.status;
  if (query.role) filter.role = query.role;
  if (query.department) filter.department = query.department;
  if (query.search) {
    // Escaped, so input like ".*" or "(" is matched literally instead of as a pattern.
    const pattern = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$or = [{ fullName: pattern }, { email: pattern }, { employeeCode: pattern }];
  }

  const descending = query.sort.startsWith('-');
  const field = descending ? query.sort.slice(1) : query.sort;
  const order: SortOrder = descending ? -1 : 1;
  // _id as a tiebreaker keeps page boundaries stable when sort values repeat (e.g. equal names).
  const sort: Record<string, SortOrder> = { [field]: order, _id: order };

  const pagination: Pagination = { page: query.page, limit: query.limit };
  const [users, total] = await Promise.all([
    User.find(filter).sort(sort).skip(skipFor(pagination)).limit(pagination.limit),
    User.countDocuments(filter),
  ]);

  return { data: users.map(toUserDTO), meta: paginationMeta(pagination, total) };
}

export async function createEmployee(
  input: CreateEmployeeInput,
  options: { bcryptCost: number },
): Promise<UserDTO> {
  const { password, ...profile } = input;
  // Duplicate email / employee code are rejected by the unique indexes, even under concurrent requests;
  // the central error handler maps them to 409 DUPLICATE_EMAIL / DUPLICATE_EMPLOYEE_CODE.
  const user = await User.create({
    ...profile,
    passwordHash: await hashPassword(password, options.bcryptCost),
    status: 'ACTIVE',
    // The admin chose this password, so the employee must replace it after signing in.
    mustChangePassword: true,
  });
  return toUserDTO(user);
}

export async function getEmployee(id: string): Promise<UserDTO> {
  const user = await User.findById(id);
  if (!user) throw notFound();
  return toUserDTO(user);
}

const countActiveAdmins = () => User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' });

/**
 * The last-admin rule (BR-12) under concurrency (docs/03-database-design.md §6.4).
 *
 * A count-then-write pre-check alone is not enough: two admins removing each other at the same moment
 * both count two active admins, both write, and none is left. MongoDB has no cross-document constraint
 * for "at least one", and a transaction would not help either (snapshot isolation allows this write
 * skew, and deactivation must not run in one, §6.3). So every write that removes an active admin is
 * followed by a re-check, and undone if it left zero:
 *
 *   write → count active admins → if 0: undo the write, refuse with LAST_ADMIN
 *
 * Whichever write drops the count to zero sees zero on its own re-check and undoes itself. Two admins
 * removing each other at once may therefore both be refused, but can never both succeed.
 */
async function refuseIfNoActiveAdminLeft(undo: () => Promise<unknown>): Promise<void> {
  if ((await countActiveAdmins()) > 0) return;
  await undo();
  throw new AppError('LAST_ADMIN');
}

const restoreAdminRole = (id: Types.ObjectId) =>
  User.updateOne({ _id: id, role: 'EMPLOYEE' }, { $set: { role: 'ADMIN' } });

/**
 * Step 1 of a demotion: changes only the role, then applies the last-admin re-check.
 * Returns whether this call changed the role (false if a concurrent request already demoted them).
 */
async function demoteAdmin(id: Types.ObjectId): Promise<boolean> {
  const demoted = await User.findOneAndUpdate(
    { _id: id, role: 'ADMIN' },
    { $set: { role: 'EMPLOYEE' } },
    { returnDocument: 'after' },
  );
  if (!demoted) return false;
  if (demoted.status === 'ACTIVE') await refuseIfNoActiveAdminLeft(() => restoreAdminRole(id));
  return true;
}

/**
 * Applies a partial profile update. Business rules (BR-12, FR-EMP-09):
 * - an admin cannot demote themselves (CANNOT_MODIFY_SELF)
 * - demoting the last active admin is refused (LAST_ADMIN), also under concurrency
 * A demotion changes the role first (with the last-admin re-check), then the other fields. If the
 * second write fails (e.g. DUPLICATE_EMAIL), the role is restored, so the request is all or nothing.
 */
export async function updateEmployee(
  id: string,
  input: UpdateEmployeeInput,
  actor: Actor,
): Promise<UserDTO> {
  const target = await User.findById(id);
  if (!target) throw notFound();

  const isDemotion = target.role === 'ADMIN' && input.role === 'EMPLOYEE';
  let demotedHere = false;
  if (isDemotion) {
    if (target._id.toString() === actor.userId) {
      throw new AppError('CANNOT_MODIFY_SELF', 'You cannot remove your own admin role');
    }
    // Fast path: refuse before writing anything. Through the API the actor is itself an active admin,
    // so this only triggers in a race; demoteAdmin() re-checks after its write for the rest.
    if (target.status === 'ACTIVE' && (await countActiveAdmins()) <= 1) {
      throw new AppError('LAST_ADMIN');
    }
    demotedHere = await demoteAdmin(target._id);
  }

  try {
    const updated = await User.findByIdAndUpdate(
      id,
      { $set: input },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw notFound(); // removed between the read and the write
    return toUserDTO(updated);
  } catch (err) {
    if (demotedHere) await restoreAdminRole(target._id);
    throw err;
  }
}

export interface DeactivationResult {
  employee: UserDTO;
  closedSession: AttendanceSessionDTO | null;
}

/**
 * Soft-deactivates an employee (FR-EMP-06, BR-05, BR-13, EC-09). History is preserved.
 *
 * Two steps, in this order and deliberately WITHOUT a transaction (docs/03-database-design.md §6.3):
 *   1. set INACTIVE (+ deactivatedAt/By) and increment tokenVersion, which revokes every token at once
 *   1b. if the target is an admin: undo step 1 and refuse with LAST_ADMIN if no active admin is left
 *   2. close any OPEN session with closeReason DEACTIVATION
 * Together with the check-in race guard this covers every interleaving with a concurrent check-in.
 * Step 1 is conditional on status ACTIVE, so concurrent deactivations change the user only once.
 */
export async function deactivateEmployee(id: string, actor: Actor): Promise<DeactivationResult> {
  const target = await User.findById(id);
  if (!target) throw notFound();

  const employeeId = target._id;
  const actorId = new Types.ObjectId(actor.userId);

  if (employeeId.equals(actorId)) {
    throw new AppError('CANNOT_MODIFY_SELF', 'You cannot deactivate your own account');
  }

  if (target.status === 'INACTIVE') {
    // Completes a deactivation that failed between steps 1 and 2: an inactive user never keeps an open session.
    await closeOpenSession({ employeeId }, { reason: 'DEACTIVATION', closedBy: actorId });
    throw new AppError('ALREADY_INACTIVE');
  }

  // Fast path for BR-12: refuse before writing anything. Through the API the caller is a different
  // active admin, so this only triggers in a race; step 1b re-checks after the write for the rest.
  if (target.role === 'ADMIN' && (await countActiveAdmins()) <= 1) {
    throw new AppError('LAST_ADMIN');
  }

  const now = clock.now();

  // Step 1
  const deactivated = await User.findOneAndUpdate(
    { _id: employeeId, status: 'ACTIVE' },
    {
      $set: { status: 'INACTIVE', deactivatedAt: now, deactivatedBy: actorId },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: 'after' },
  );
  if (!deactivated) {
    // A concurrent request deactivated them first (and is closing the session itself).
    throw new AppError('ALREADY_INACTIVE');
  }

  // Step 1b (BR-12): undo and refuse if this left no active admin. It runs before step 2, so a refused
  // deactivation closes no session. The tokenVersion increment is kept: restoring it could revive
  // tokens that a concurrent admin password reset meant to revoke, so the admin just signs in again.
  if (deactivated.role === 'ADMIN') {
    await refuseIfNoActiveAdminLeft(() =>
      User.updateOne(
        { _id: employeeId, status: 'INACTIVE', deactivatedAt: now, deactivatedBy: actorId },
        { $set: { status: 'ACTIVE', deactivatedAt: null, deactivatedBy: null } },
      ),
    );
  }

  // Step 2
  const closedSession = await closeOpenSession(
    { employeeId },
    { reason: 'DEACTIVATION', closedBy: actorId, now },
  );

  return {
    employee: toUserDTO(deactivated),
    closedSession: closedSession ? toSessionDTO(closedSession) : null,
  };
}

/**
 * Reactivates a deactivated employee (FR-EMP-07, EC-19). History is unchanged, and they start with no
 * open session (deactivation closed it). Their pre-deactivation tokens stay revoked: deactivation
 * incremented tokenVersion, so they must log in again. One conditional update, so concurrent requests
 * reactivate once and the rest get ALREADY_ACTIVE.
 */
export async function reactivateEmployee(id: string): Promise<UserDTO> {
  const reactivated = await User.findOneAndUpdate(
    { _id: id, status: 'INACTIVE' },
    { $set: { status: 'ACTIVE', deactivatedAt: null, deactivatedBy: null } },
    { returnDocument: 'after' },
  );
  if (reactivated) return toUserDTO(reactivated);

  if (!(await User.exists({ _id: id }))) throw notFound();
  throw new AppError('ALREADY_ACTIVE');
}

/**
 * Admin sets a temporary password (FR-EMP-08, A-10) and revokes the employee's tokens (BR-13).
 * The employee must change it after signing in (mustChangePassword, FR-AUTH-07).
 * Works on inactive employees too, so an account can be prepared before it is reactivated.
 * Not on the caller's own account: that would let a stolen admin token set a new password without
 * knowing the current one, so admins change their own password via PATCH /auth/me/password.
 */
export async function resetEmployeePassword(
  id: string,
  newPassword: string,
  actor: Actor,
  options: { bcryptCost: number },
): Promise<void> {
  if (id === actor.userId) {
    throw new AppError('CANNOT_MODIFY_SELF', 'Use change password for your own account');
  }
  const result = await User.updateOne(
    { _id: id },
    {
      $set: {
        passwordHash: await hashPassword(newPassword, options.bcryptCost),
        mustChangePassword: true,
      },
      $inc: { tokenVersion: 1 },
    },
  );
  if (result.matchedCount === 0) throw notFound();
}
