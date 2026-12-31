import type { Request, RequestHandler } from 'express';
import type { z, ZodType } from 'zod';
import { AppError, type ValidationIssue, zodIssuesToDetails } from '../lib/errors.js';

export interface RequestSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

type Output<T> = T extends ZodType ? z.output<T> : undefined;

export interface Validated<S extends RequestSchemas> {
  body: Output<S['body']>;
  query: Output<S['query']>;
  params: Output<S['params']>;
}

const PARTS = ['params', 'query', 'body'] as const;

/**
 * Parses body, query and params with the given Zod schemas and stores the results on `req.validated`.
 * Express 5 makes `req.query` read-only, so the parsed values are kept separately.
 *
 * - All parts are checked, and every issue is reported together, with paths like `body.email`.
 * - A missing body is treated as `{}`, so empty-body POSTs still go through strict schemas.
 */
export function validate<S extends RequestSchemas>(schemas: S): RequestHandler {
  return (req, _res, next) => {
    const issues: ValidationIssue[] = [];
    const result: Record<string, unknown> = {};

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;

      const input: unknown = part === 'body' ? (req.body ?? {}) : req[part];
      const parsed = schema.safeParse(input);
      if (parsed.success) {
        result[part] = parsed.data;
      } else {
        issues.push(...zodIssuesToDetails(parsed.error, part));
      }
    }

    if (issues.length > 0) {
      next(new AppError('VALIDATION_ERROR', undefined, issues));
      return;
    }

    req.validated = result;
    next();
  };
}

/**
 * Typed access to the values parsed by `validate(schemas)`. Pass the same schemas object used on the route.
 * Throws if the route forgot the `validate` middleware (a programming error, so it surfaces as a 500).
 */
export function getValidated<S extends RequestSchemas>(req: Request, _schemas: S): Validated<S> {
  if (req.validated === undefined) {
    throw new Error('getValidated() called on a route without validate() middleware');
  }
  // Safe by construction: validate(schemas) stored exactly the parsed output of these schemas.
  return req.validated as unknown as Validated<S>;
}
