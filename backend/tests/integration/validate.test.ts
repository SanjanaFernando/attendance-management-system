import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { logger } from '../../src/lib/logger.js';
import { emptyBodySchema, idParamsSchema } from '../../src/lib/validation.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { getValidated, validate } from '../../src/middleware/validate.js';
import { requestContext } from '../../src/middleware/request-context.js';

interface ErrorBody {
  error: { code: string; details: { path: string; message: string }[] };
}

const createSchemas = {
  params: idParamsSchema,
  query: z.object({ page: z.coerce.number().int().min(1).default(1) }).strict(),
  body: z
    .object({
      email: z.email().transform((e) => e.toLowerCase()),
      name: z.string().min(2),
    })
    .strict(),
};

const emptySchemas = { body: emptyBodySchema };

function buildApp(): Express {
  const app = express();
  app.use(requestContext({ logRequests: false }));
  app.use(express.json());

  app.post('/things/:id', validate(createSchemas), (req, res) => {
    const { params, query, body } = getValidated(req, createSchemas);
    // Typed: params.id is string, query.page is number, body.email is string.
    res.json({ data: { id: params.id, page: query.page, email: body.email, name: body.name } });
  });

  app.post('/actions/check-in', validate(emptySchemas), (_req, res) => {
    res.status(201).json({ data: { ok: true } });
  });

  app.get('/no-validate', (req, res) => {
    getValidated(req, emptySchemas);
    res.json({});
  });

  app.use(errorHandler);
  return app;
}

const app = buildApp();
const VALID_ID = '665f1c2ab3c4d5e6f7a8b9c0';

describe('validate middleware', () => {
  it('passes parsed, transformed and defaulted values to the handler', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID.toUpperCase()}`)
      .send({ email: 'Asha.Rao@LessTaxi.Example', name: 'Asha' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { id: VALID_ID, page: 1, email: 'asha.rao@lesstaxi.example', name: 'Asha' },
    });
  });

  it('coerces query strings', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID}?page=3`)
      .send({ email: 'a@b.co', name: 'Al' });
    expect((res.body as { data: { page: number } }).data.page).toBe(3);
  });

  it('reports issues from params, query and body together with prefixed paths', async () => {
    const res = await request(app)
      .post('/things/not-an-id?page=0')
      .send({ email: 'nope', name: 'A' });
    const body = res.body as ErrorBody;

    expect(res.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.map((d) => d.path).sort()).toEqual([
      'body.email',
      'body.name',
      'params.id',
      'query.page',
    ]);
  });

  it('rejects unknown body keys (mass assignment)', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID}`)
      .send({ email: 'a@b.co', name: 'Al', role: 'ADMIN' });
    const body = res.body as ErrorBody;
    expect(res.status).toBe(400);
    expect(body.error.details).toEqual([
      { path: 'body', message: expect.stringContaining('role') as string },
    ]);
  });

  it('rejects unknown query keys', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID}?employeeId=${VALID_ID}`)
      .send({ email: 'a@b.co', name: 'Al' });
    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).error.details[0]!.path).toBe('query');
  });

  it('rejects repeated query parameters (parameter pollution)', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID}?page=1&page=2`)
      .send({ email: 'a@b.co', name: 'Al' });
    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).error.details[0]!.path).toBe('query.page');
  });

  it('rejects operator objects where a string is expected (NoSQL injection)', async () => {
    const res = await request(app)
      .post(`/things/${VALID_ID}`)
      .send({ email: { $ne: null }, name: 'Al' });
    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).error.details[0]!.path).toBe('body.email');
  });

  describe('strict empty body', () => {
    it('accepts a request with no body', async () => {
      const res = await request(app).post('/actions/check-in');
      expect(res.status).toBe(201);
    });

    it('accepts {}', async () => {
      const res = await request(app).post('/actions/check-in').send({});
      expect(res.status).toBe(201);
    });

    it('rejects a client-supplied timestamp', async () => {
      const res = await request(app)
        .post('/actions/check-in')
        .send({ checkInAt: '2020-01-01T00:00:00.000Z' });
      const body = res.body as ErrorBody;
      expect(res.status).toBe(400);
      expect(body.error.details[0]!.message).toContain('checkInAt');
    });

    it('rejects a non-object JSON body', async () => {
      const res = await request(app)
        .post('/actions/check-in')
        .set('Content-Type', 'application/json')
        .send('[]');
      expect(res.status).toBe(400);
    });
  });

  it('surfaces a missing validate() middleware as a 500', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/no-validate');
    expect(res.status).toBe(500);
    expect(logSpy).toHaveBeenCalledOnce();
  });
});
