import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { isDuplicateKeyError } from '../../../src/db/errors.js';
import { toAppError } from '../../../src/middleware/error-handler.js';
import { User, USER_INDEX } from '../../../src/modules/users/user.model.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createUser, DEFAULT_PASSWORD } from '../../helpers/factories.js';

useTestDatabase();

/** Captures the rejection of a promise (or fails if it resolves). */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected the operation to fail');
}

describe('users indexes', () => {
  it('has unique, explicitly named indexes on email and employeeCode', async () => {
    const indexes = await User.collection.indexes();
    const byName = new Map(indexes.map((i) => [i.name, i]));

    expect(byName.get(USER_INDEX.email)).toMatchObject({ key: { email: 1 }, unique: true });
    expect(byName.get(USER_INDEX.employeeCode)).toMatchObject({
      key: { employeeCode: 1 },
      unique: true,
    });
    expect(byName.get(USER_INDEX.statusRole)).toMatchObject({ key: { status: 1, role: 1 } });
  });

  it('has no duplicate auto-named indexes on the unique fields', async () => {
    const indexes = await User.collection.indexes();
    expect(indexes.filter((i) => 'email' in i.key)).toHaveLength(1);
    expect(indexes.filter((i) => 'employeeCode' in i.key)).toHaveLength(1);
  });
});

describe('unique email (BR-01, BR-02)', () => {
  it('rejects a duplicate email with E11000 on uniq_email, mapped to DUPLICATE_EMAIL', async () => {
    await createUser({ email: 'asha.rao@lesstaxi.test' });
    const err = await rejectionOf(createUser({ email: 'asha.rao@lesstaxi.test' }));

    expect(isDuplicateKeyError(err, USER_INDEX.email)).toBe(true);
    const appError = toAppError(err);
    expect(appError.code).toBe('DUPLICATE_EMAIL');
    expect(appError.status).toBe(409);
    expect(appError.message).not.toContain('asha');
  });

  it('treats emails differing only by case or surrounding spaces as duplicates', async () => {
    await createUser({ email: 'asha.rao@lesstaxi.test' });
    const err = await rejectionOf(createUser({ email: '  Asha.Rao@LessTaxi.TEST ' }));
    expect(toAppError(err).code).toBe('DUPLICATE_EMAIL');
  });

  it('keeps the email of an inactive user reserved', async () => {
    await createUser({ email: 'former@lesstaxi.test', status: 'INACTIVE' });
    const err = await rejectionOf(createUser({ email: 'former@lesstaxi.test' }));
    expect(toAppError(err).code).toBe('DUPLICATE_EMAIL');
  });

  it('allows exactly one of many concurrent creates with the same email', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => createUser({ email: 'race@lesstaxi.test' })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await User.countDocuments({ email: 'race@lesstaxi.test' })).toBe(1);
  });
});

describe('unique employee code (BR-01, BR-02)', () => {
  it('rejects a duplicate code, mapped to DUPLICATE_EMPLOYEE_CODE', async () => {
    await createUser({ employeeCode: 'LT-0042' });
    const err = await rejectionOf(createUser({ employeeCode: 'LT-0042' }));

    expect(isDuplicateKeyError(err, USER_INDEX.employeeCode)).toBe(true);
    expect(toAppError(err).code).toBe('DUPLICATE_EMPLOYEE_CODE');
  });

  it('treats codes differing only by case or spaces as duplicates', async () => {
    await createUser({ employeeCode: 'LT-0042' });
    const err = await rejectionOf(createUser({ employeeCode: ' lt-0042 ' }));
    expect(toAppError(err).code).toBe('DUPLICATE_EMPLOYEE_CODE');
  });
});

describe('normalisation and defaults', () => {
  it('normalises email and code and applies defaults', async () => {
    const { user } = await createUser({ email: ' Mixed@Case.Test ', employeeCode: ' lt-7 ' });

    expect(user.email).toBe('mixed@case.test');
    expect(user.employeeCode).toBe('LT-7');
    expect(user).toMatchObject({
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      tokenVersion: 0,
      department: null,
      designation: null,
      phone: null,
      joinedOn: null,
      lastLoginAt: null,
      deactivatedAt: null,
      deactivatedBy: null,
    });
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });
});

describe('password hash protection (NFR-01, T3)', () => {
  it('is not returned by default queries', async () => {
    const { user } = await createUser();
    const found = await User.findById(user._id).orFail();
    expect(found.passwordHash).toBeUndefined();

    const lean = await User.findById(user._id).lean().orFail();
    expect(lean).not.toHaveProperty('passwordHash');
  });

  it('is available only when explicitly selected, and is a bcrypt hash', async () => {
    const { user } = await createUser();
    const found = await User.findById(user._id).select('+passwordHash').orFail();
    expect(found.passwordHash).toMatch(/^\$2b\$04\$/);
    expect(found.passwordHash).not.toContain(DEFAULT_PASSWORD);
  });

  it('is stripped (with tokenVersion) by toJSON and toObject', async () => {
    const { user } = await createUser();
    const withHash = await User.findById(user._id).select('+passwordHash').orFail();

    for (const plain of [
      withHash.toJSON(),
      withHash.toObject(),
      JSON.parse(JSON.stringify(withHash)),
    ]) {
      expect(plain).not.toHaveProperty('passwordHash');
      expect(plain).not.toHaveProperty('tokenVersion');
    }
  });
});

describe('schema rules', () => {
  describe('employeeCode is immutable (BR-03)', () => {
    // With strict: 'throw', Mongoose rejects the change loudly instead of silently ignoring it:
    // the assignment records a validation error and save() rejects.
    it('rejects save() after the code is changed on a document', async () => {
      const { user } = await createUser({ employeeCode: 'LT-0001' });
      user.employeeCode = 'LT-9999';

      await expect(user.save()).rejects.toThrow(/employeeCode.+immutable/);
      const reloaded = await User.findById(user._id).orFail();
      expect(reloaded.employeeCode).toBe('LT-0001');
    });

    it.each([
      [
        'updateOne',
        (id: unknown) => User.updateOne({ _id: id }, { $set: { employeeCode: 'LT-8888' } }),
      ],
      [
        'findOneAndUpdate',
        (id: unknown) => User.findOneAndUpdate({ _id: id }, { employeeCode: 'LT-7777' }),
      ],
    ])('cannot be changed with %s', async (_name, update) => {
      const { user } = await createUser({ employeeCode: 'LT-0001' });

      // Either rejected or stripped; in both cases the stored code must be unchanged.
      await update(user._id).catch(() => undefined);

      const reloaded = await User.findById(user._id).orFail();
      expect(reloaded.employeeCode).toBe('LT-0001');
    });
  });

  it('rejects unknown fields (strict: throw)', async () => {
    const err = await rejectionOf(createUser({ isSuperUser: true } as never));
    expect(err).toBeInstanceOf(mongoose.Error.StrictModeError);
  });

  it.each([
    ['employeeCode', { employeeCode: 'no spaces allowed' }],
    ['role', { role: 'SUPERADMIN' as never }],
    ['status', { status: 'DELETED' as never }],
    ['phone', { phone: 'call-me<script>' }],
  ])('rejects an invalid %s with a ValidationError', async (path, overrides) => {
    const err = await rejectionOf(createUser(overrides));
    expect(err).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(Object.keys((err as mongoose.Error.ValidationError).errors)).toContain(path);
  });
});
