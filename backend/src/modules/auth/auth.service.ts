import type { Types } from 'mongoose';
import { clock } from '../../lib/clock.js';
import { AppError } from '../../lib/errors.js';
import { signAccessToken } from '../../lib/jwt.js';
import { getDummyHash, hashPassword, verifyPassword } from '../../lib/password.js';
import { toUserDTO, type UserDTO } from '../users/user.mapper.js';
import { type Role, User } from '../users/user.model.js';
import type { ChangePasswordInput, LoginInput } from './auth.schemas.js';

export interface AuthSettings {
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptCost: number;
}

export interface IssuedToken {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface LoginResult extends IssuedToken {
  user: UserDTO;
}

/** Signs an access token carrying the user's current tokenVersion. */
function issueToken(
  user: { _id: Types.ObjectId; role: Role; tokenVersion: number },
  settings: AuthSettings,
): IssuedToken {
  const accessToken = signAccessToken(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    { secret: settings.jwtSecret, expiresInSeconds: settings.jwtExpiresInSeconds },
  );
  return { accessToken, tokenType: 'Bearer', expiresIn: settings.jwtExpiresInSeconds };
}

/**
 * Unknown email, wrong password and inactive account all fail with the same error after the same
 * amount of bcrypt work, so neither the response nor its timing reveals which case occurred (T10).
 */
export async function login(input: LoginInput, settings: AuthSettings): Promise<LoginResult> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');

  if (!user) {
    await verifyPassword(input.password, await getDummyHash(settings.bcryptCost));
    throw new AppError('INVALID_CREDENTIALS');
  }

  // Check the password before the status so an inactive account costs the same time.
  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches || user.status !== 'ACTIVE') {
    throw new AppError('INVALID_CREDENTIALS');
  }

  const now = clock.now();
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
  user.lastLoginAt = now;

  return { ...issueToken(user, settings), user: toUserDTO(user) };
}

/** Profile of the authenticated user. */
export async function getCurrentUser(userId: string): Promise<UserDTO> {
  const user = await User.findById(userId);
  if (!user) {
    // Only possible if the user vanished after authenticate() ran.
    throw new AppError('UNAUTHENTICATED');
  }
  return toUserDTO(user);
}

/**
 * Changes the caller's own password (FR-AUTH-04, API spec §3.4). Also clears mustChangePassword, which
 * completes the forced change of an admin-set temporary password (FR-AUTH-07). Incrementing tokenVersion revokes every
 * outstanding token, including the one used for this request, so a fresh token is returned (BR-13).
 *
 * The write is conditional on the hash that was just verified and on the user still being ACTIVE. If a
 * concurrent change or a deactivation got there first, nothing is written and the caller gets 401: in
 * both cases their token has already been revoked by the other operation.
 */
export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  settings: AuthSettings,
): Promise<IssuedToken> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new AppError('UNAUTHENTICATED');

  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError('INVALID_CURRENT_PASSWORD');
  }

  const updated = await User.findOneAndUpdate(
    { _id: user._id, passwordHash: user.passwordHash, status: 'ACTIVE' },
    {
      $set: {
        passwordHash: await hashPassword(input.newPassword, settings.bcryptCost),
        mustChangePassword: false,
      },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: 'after' },
  ).select('role tokenVersion');
  if (!updated) throw new AppError('UNAUTHENTICATED');

  return issueToken(updated, settings);
}
