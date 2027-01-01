/**
 * Client-side mirror of the API's password policy (API spec §3.4): 8–72 bytes (bcrypt's limit), at least
 * one letter and one digit. For immediate feedback only; the API stays the authority.
 */
export const PASSWORD_POLICY_HINT = '8–72 characters, with at least one letter and one digit.';

export function meetsPasswordPolicy(password: string): boolean {
  const bytes = new TextEncoder().encode(password).length;
  return password.length >= 8 && bytes <= 72 && /\p{L}/u.test(password) && /\p{Nd}/u.test(password);
}
