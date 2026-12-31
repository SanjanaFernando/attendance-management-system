import { describe, expect, it } from 'vitest';
import { verifyPassword } from '../../../src/lib/password.js';
import {
  parseSeedAdminInput,
  seedAdmin,
  SeedAdminError,
  type SeedAdminInput,
} from '../../../src/modules/users/seed-admin.js';
import { User } from '../../../src/modules/users/user.model.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser, TEST_BCRYPT_COST } from '../../helpers/factories.js';

useTestDatabase();

const SEED_ENV = {
  SEED_ADMIN_EMAIL: '  Admin@LessTaxi.Test ',
  SEED_ADMIN_PASSWORD: 'Str0ng-admin-pass',
  SEED_ADMIN_CODE: 'lt-0001',
  SEED_ADMIN_NAME: ' System Administrator ',
};

const input = (): SeedAdminInput => parseSeedAdminInput(SEED_ENV);
const options = { bcryptCost: TEST_BCRYPT_COST };

describe('parseSeedAdminInput', () => {
  it('normalises the values', () => {
    expect(input()).toEqual({
      SEED_ADMIN_EMAIL: 'admin@lesstaxi.test',
      SEED_ADMIN_PASSWORD: 'Str0ng-admin-pass',
      SEED_ADMIN_CODE: 'LT-0001',
      SEED_ADMIN_NAME: 'System Administrator',
    });
  });

  it('names every invalid variable without echoing values', () => {
    const bad = {
      SEED_ADMIN_EMAIL: 'not-an-email',
      SEED_ADMIN_PASSWORD: 'weakpass',
      SEED_ADMIN_CODE: 'x',
      SEED_ADMIN_NAME: undefined,
    };
    try {
      parseSeedAdminInput(bad);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(SeedAdminError);
      const message = (err as Error).message;
      for (const key of Object.keys(bad)) expect(message).toContain(key);
      expect(message).toContain('must contain at least one digit');
      expect(message).not.toContain('weakpass');
      expect(message).not.toContain('not-an-email');
    }
  });
});

describe('seedAdmin', () => {
  it('creates an active admin when none exists, storing only a bcrypt hash', async () => {
    const result = await seedAdmin(input(), options);

    expect(result).toMatchObject({
      created: true,
      email: 'admin@lesstaxi.test',
      employeeCode: 'LT-0001',
    });
    const admin = await User.findOne({ email: 'admin@lesstaxi.test' })
      .select('+passwordHash')
      .orFail();
    expect(admin).toMatchObject({
      role: 'ADMIN',
      status: 'ACTIVE',
      fullName: 'System Administrator',
    });
    expect(admin.passwordHash).not.toBe(SEED_ENV.SEED_ADMIN_PASSWORD);
    expect(await verifyPassword(SEED_ENV.SEED_ADMIN_PASSWORD, admin.passwordHash)).toBe(true);
  });

  it('is idempotent: a second run changes nothing', async () => {
    await seedAdmin(input(), options);
    const second = await seedAdmin(input(), options);

    expect(second).toEqual({ created: false, reason: 'ACTIVE_ADMIN_EXISTS' });
    expect(await User.countDocuments({ role: 'ADMIN' })).toBe(1);
  });

  it('does nothing if any other active admin exists', async () => {
    await createAdmin({ email: 'existing.admin@lesstaxi.test' });
    expect(await seedAdmin(input(), options)).toEqual({
      created: false,
      reason: 'ACTIVE_ADMIN_EXISTS',
    });
    expect(await User.exists({ email: 'admin@lesstaxi.test' })).toBeNull();
  });

  it('creates an admin when only employees and inactive admins exist (recovery path)', async () => {
    await createUser();
    await createAdmin({ status: 'INACTIVE' });

    const result = await seedAdmin(input(), options);
    expect(result.created).toBe(true);
    expect(await User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' })).toBe(1);
  });

  it('fails clearly when the email belongs to another user', async () => {
    await createUser({ email: 'admin@lesstaxi.test' });
    await expect(seedAdmin(input(), options)).rejects.toThrow(
      /SEED_ADMIN_EMAIL is already used by another user/,
    );
  });

  it('fails clearly when the employee code belongs to another user', async () => {
    await createUser({ employeeCode: 'LT-0001' });
    await expect(seedAdmin(input(), options)).rejects.toThrow(
      /SEED_ADMIN_CODE is already used by another user/,
    );
  });
});
