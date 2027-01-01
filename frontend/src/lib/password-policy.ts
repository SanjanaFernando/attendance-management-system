/**
 * Client-side mirror of the API's password policy (API spec §3.4): 8–72 bytes (bcrypt's limit), at least
 * one letter and one digit. For immediate feedback only; the API stays the authority.
 */
export const PASSWORD_POLICY_HINT = '8–72 characters, with at least one letter and one digit.';

export function meetsPasswordPolicy(password: string): boolean {
  const bytes = new TextEncoder().encode(password).length;
  return password.length >= 8 && bytes <= 72 && /\p{L}/u.test(password) && /\p{Nd}/u.test(password);
}

/** No look-alike characters (0/O, 1/l/I), so a password read out or copied by hand is typed correctly. */
const LETTERS = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALPHABET = LETTERS + DIGITS;

/** A uniformly random index below `max`, from the platform CSPRNG (rejection sampling avoids bias). */
function randomIndex(max: number, random: (bytes: Uint8Array) => Uint8Array): number {
  const limit = 256 - (256 % max);
  const byte = new Uint8Array(1);
  for (;;) {
    random(byte);
    if (byte[0]! < limit) return byte[0]! % max;
  }
}

/**
 * A random temporary password for an admin to hand to an employee (assignment brief: "generate a
 * temporary password"). 12 characters (~70 bits), always at least one letter and one digit, so it meets
 * the password policy. The employee must replace it at first sign-in (FR-AUTH-07).
 */
export function generateTemporaryPassword(
  length = 12,
  random: (bytes: Uint8Array) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  const chars = [
    LETTERS[randomIndex(LETTERS.length, random)]!,
    DIGITS[randomIndex(DIGITS.length, random)]!,
  ];
  while (chars.length < length) chars.push(ALPHABET[randomIndex(ALPHABET.length, random)]!);
  // Fisher–Yates, so the guaranteed letter and digit are not always first.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1, random);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}
