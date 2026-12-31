import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../../src/lib/password.js';
import { passwordPolicySchema } from '../../../src/lib/validation.js';

describe('hashPassword / verifyPassword', () => {
  it('round-trips and uses the requested cost', async () => {
    const hash = await hashPassword('Passw0rd-123', 4);
    expect(hash).toMatch(/^\$2b\$04\$.{53}$/);
    expect(await verifyPassword('Passw0rd-123', hash)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('Passw0rd-123', 4);
    expect(await verifyPassword('Passw0rd-124', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-Pass1', 4),
      hashPassword('same-Pass1', 4),
    ]);
    expect(a).not.toBe(b);
  });
});

describe('passwordPolicySchema', () => {
  const issues = (value: string): string[] => {
    const result = passwordPolicySchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };

  it.each(['Passw0rd', 'abcdefg1', 'Ünïcödé-9', '12345678a', 'x'.repeat(71) + '1'])(
    'accepts %j',
    (value) => {
      expect(issues(value)).toEqual([]);
    },
  );

  it('requires at least 8 characters', () => {
    expect(issues('Pass1')).toContain('must be at least 8 characters');
  });

  it('requires a letter and a digit', () => {
    expect(issues('12345678')).toContain('must contain at least one letter');
    expect(issues('password')).toContain('must contain at least one digit');
  });

  it('limits by bytes (bcrypt), not characters', () => {
    expect(issues('a1' + 'x'.repeat(70))).toEqual([]); // 72 bytes
    expect(issues('a1' + 'x'.repeat(71))).toContain('must be at most 72 bytes'); // 73 bytes
    // 30 characters but 90 bytes: each "€" is 3 bytes in UTF-8.
    expect(issues('a1' + '€'.repeat(28))).toContain('must be at most 72 bytes');
  });
});
