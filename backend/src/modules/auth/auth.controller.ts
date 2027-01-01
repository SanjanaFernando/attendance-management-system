import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { getValidated } from '../../middleware/validate.js';
import { changePasswordSchemas, loginSchemas } from './auth.schemas.js';
import { type AuthSettings, changePassword, getCurrentUser, login } from './auth.service.js';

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

  const changePasswordHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    const { body } = getValidated(req, changePasswordSchemas);
    const token = await changePassword(userId, body, settings);
    res.set('Cache-Control', 'no-store').json({ data: token });
  };

  return { login: loginHandler, me: meHandler, changePassword: changePasswordHandler };
}
