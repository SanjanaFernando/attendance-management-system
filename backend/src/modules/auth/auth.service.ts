import { clock } from '../../lib/clock.js';
import { AppError } from '../../lib/errors.js';
import { signAccessToken } from '../../lib/jwt.js';
import { getDummyHash, verifyPassword } from '../../lib/password.js';
import { toUserDTO, type UserDTO } from '../users/user.mapper.js';
import { User } from '../users/user.model.js';
import type { LoginInput } from './auth.schemas.js';

export interface AuthSettings {
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptCost: number;
}

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserDTO;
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

  const accessToken = signAccessToken(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    { secret: settings.jwtSecret, expiresInSeconds: settings.jwtExpiresInSeconds },
  );

  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: settings.jwtExpiresInSeconds,
    user: toUserDTO(user),
  };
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
