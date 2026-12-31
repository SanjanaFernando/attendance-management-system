import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { getValidated } from '../../middleware/validate.js';
import { loginSchemas } from './auth.schemas.js';
import { type AuthSettings, getCurrentUser, login } from './auth.service.js';

export function createAuthController(settings: AuthSettings) {
  const loginHandler: RequestHandler = async (req, res) => {
    const { body } = getValidated(req, loginSchemas);
    const result = await login(body, settings);
    // Responses carrying tokens must never be cached by browsers or proxies.
    res.set('Cache-Control', 'no-store').status(200).json({ data: result });
  };

  const meHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    res.set('Cache-Control', 'no-store').json({ data: await getCurrentUser(userId) });
  };

  return { login: loginHandler, me: meHandler };
}
