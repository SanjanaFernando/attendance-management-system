import type { AppConfig } from '../../src/config/env.js';
import { durationToSeconds, signAccessToken } from '../../src/lib/jwt.js';
import type { UserDocument } from '../../src/modules/users/user.model.js';

/**
 * Signs a token for a user directly (fast). The login endpoint itself is covered by the auth suite.
 * Uses the user's current role and tokenVersion, exactly as login would.
 */
export function tokenFor(user: UserDocument, config: AppConfig): string {
  return signAccessToken(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    { secret: config.JWT_SECRET, expiresInSeconds: durationToSeconds(config.JWT_EXPIRES_IN) },
  );
}

export const bearer = (token: string): string => `Bearer ${token}`;
