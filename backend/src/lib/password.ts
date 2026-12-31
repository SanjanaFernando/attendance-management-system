import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';

/** bcrypt only uses the first 72 bytes of its input; longer passwords are rejected by validation, not truncated. */
export const BCRYPT_MAX_BYTES = 72;

export async function hashPassword(plain: string, cost: number): Promise<string> {
  return bcrypt.hash(plain, cost);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

const dummyHashes = new Map<number, Promise<string>>();

/**
 * A hash of a random value at the given cost, computed once per cost.
 * Login compares against it when the email is unknown, so "no such user" takes as long as
 * "wrong password" and response timing does not reveal which emails exist.
 */
export function getDummyHash(cost: number): Promise<string> {
  let hash = dummyHashes.get(cost);
  if (!hash) {
    hash = hashPassword(randomBytes(16).toString('hex'), cost);
    dummyHashes.set(cost, hash);
  }
  return hash;
}
