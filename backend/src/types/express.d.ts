import 'express-serve-static-core';
import type { AuthContext } from '../middleware/authenticate.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by the requestContext middleware for every request. */
    requestId: string;
    /** Set by the validate() middleware. Read it through getValidated() for typing. */
    validated?: Record<string, unknown>;
    /** Set by authenticate(). Read it through requireAuth(). */
    auth?: AuthContext;
  }
}
