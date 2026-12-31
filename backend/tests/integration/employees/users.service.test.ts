import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/lib/errors.js';
import { User } from '../../../src/modules/users/user.model.js';
import { updateEmployee } from '../../../src/modules/users/users.service.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin } from '../../helpers/factories.js';

useTestDatabase();

/**
 * Through the API, the caller of PATCH /employees is itself an active admin, so demoting a *different*
 * admin always leaves at least one. LAST_ADMIN can therefore only trigger in a race (e.g. the caller was
 * demoted concurrently). These tests call the service directly to prove the safety net works.
 */
describe('updateEmployee: last active admin guard (BR-12)', () => {
  it('refuses to demote the only active admin', async () => {
    const { user: onlyAdmin } = await createAdmin();
    const { user: formerAdmin } = await createAdmin({ status: 'INACTIVE' });

    const err: unknown = await updateEmployee(
      onlyAdmin._id.toString(),
      { role: 'EMPLOYEE' },
      { userId: formerAdmin._id.toString() },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('LAST_ADMIN');
    expect((await User.findById(onlyAdmin._id).orFail()).role).toBe('ADMIN');
  });

  it('allows demoting an inactive admin (it does not reduce the active admin count)', async () => {
    const { user: activeAdmin } = await createAdmin();
    const { user: inactiveAdmin } = await createAdmin({ status: 'INACTIVE' });

    const dto = await updateEmployee(
      inactiveAdmin._id.toString(),
      { role: 'EMPLOYEE' },
      { userId: activeAdmin._id.toString() },
    );
    expect(dto.role).toBe('EMPLOYEE');
  });
});
