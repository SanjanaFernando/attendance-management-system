import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by the requestContext middleware for every request. */
    requestId: string;
  }
}
