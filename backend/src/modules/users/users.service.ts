import type { QueryFilter, SortOrder } from 'mongoose';
import { AppError } from '../../lib/errors.js';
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
  });
  return toUserDTO(user);
}

export async function getEmployee(id: string): Promise<UserDTO> {
  const user = await User.findById(id);
  if (!user) throw notFound();
  return toUserDTO(user);
}

/**
 * Applies a partial profile update. Business rules (BR-12, FR-EMP-09):
 * - an admin cannot demote themselves (CANNOT_MODIFY_SELF)
 * - demoting the last active admin is refused (LAST_ADMIN)
 */
export async function updateEmployee(
  id: string,
  input: UpdateEmployeeInput,
  actor: Actor,
): Promise<UserDTO> {
  const target = await User.findById(id);
  if (!target) throw notFound();

  const isDemotion = target.role === 'ADMIN' && input.role === 'EMPLOYEE';
  if (isDemotion) {
    if (target._id.toString() === actor.userId) {
      throw new AppError('CANNOT_MODIFY_SELF', 'You cannot remove your own admin role');
    }
    if (target.status === 'ACTIVE') {
      // Through the API the actor is itself an active admin, so this only triggers in a race between
      // two admins. Kept as a safety net (accepted race window: docs/03-database-design.md §6.4).
      const activeAdmins = await User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' });
      if (activeAdmins <= 1) throw new AppError('LAST_ADMIN');
    }
  }

  const updated = await User.findByIdAndUpdate(
    id,
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw notFound(); // removed between the read and the write
  return toUserDTO(updated);
}
