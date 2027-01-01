import { describe, expect, it } from 'vitest';
import { generateTemporaryPassword, meetsPasswordPolicy } from '@/lib/password-policy';

describe('meetsPasswordPolicy (mirrors API spec §3.4)', () => {
  it.each([
    ['Passw0rd', true],
    ['Pässw0rd', true],
    ['Short1a', false],
    ['onlyletters', false],
    ['12345678', false],
    [`A1${'x'.repeat(70)}`, true], // 72 bytes
    [`A1${'x'.repeat(71)}`, false], // 73 bytes
    [`A1${'é'.repeat(36)}`, false], // 38 characters but 74 bytes
  ])('%s → %s', (password, expected) => {
    expect(meetsPasswordPolicy(password)).toBe(expected);
  });
});

describe('generateTemporaryPassword', () => {
  it('always meets the password policy (500 samples)', () => {
    for (let i = 0; i < 500; i += 1) {
      const password = generateTemporaryPassword();
      expect(password).toHaveLength(12);
      expect(meetsPasswordPolicy(password)).toBe(true);
    }
  });

  it('uses no look-alike characters (0, O, 1, l, I)', () => {
    const all = Array.from({ length: 200 }, () => generateTemporaryPassword()).join('');
    expect(all).toMatch(/^[a-km-zA-HJ-NP-Z2-9]+$/);
  });

  it('is not predictable: 200 samples are all different', () => {
    const samples = new Set(Array.from({ length: 200 }, () => generateTemporaryPassword()));
    expect(samples.size).toBe(200);
  });

  it('still includes a digit when the random source keeps favouring letters', () => {
    // A source that always returns 0 picks the first character of every set: 'a' and '2'.
    const zeros = (bytes: Uint8Array) => bytes.fill(0);
    const password = generateTemporaryPassword(12, zeros);
    expect(meetsPasswordPolicy(password)).toBe(true);
    expect(password).toContain('2');
  });

  it('honours a custom length', () => {
    expect(generateTemporaryPassword(20)).toHaveLength(20);
  });
});
