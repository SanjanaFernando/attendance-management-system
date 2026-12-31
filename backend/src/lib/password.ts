import bcrypt from 'bcrypt';

/** bcrypt only uses the first 72 bytes of its input; longer passwords are rejected by validation, not truncated. */
export const BCRYPT_MAX_BYTES = 72;

export async function hashPassword(plain: string, cost: number): Promise<string> {
  return bcrypt.hash(plain, cost);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
