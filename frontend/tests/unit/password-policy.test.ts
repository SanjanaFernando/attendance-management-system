import { describe, expect, it } from 'vitest';
import { meetsPasswordPolicy } from '@/lib/password-policy';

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
