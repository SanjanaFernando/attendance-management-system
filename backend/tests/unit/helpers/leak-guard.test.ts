import express from 'express';
import { describe, expect, it } from 'vitest';
import { api, assertNoSensitiveData, findSensitiveData } from '../../helpers/api.js';

describe('findSensitiveData', () => {
  it.each([
    ['{"passwordHash":"x"}', 'passwordHash field'],
    ['{"user":{"PasswordHash":"x"}}', 'passwordHash field'],
    ['{"tokenVersion":3}', 'tokenVersion field'],
    ['{"a":[{"tokenVersion" : 0}]}', 'tokenVersion field'],
    ['{"value":"$2b$12$abcdefghijklmnopqrstuv"}', 'bcrypt hash'],
    ['{"value":"$2a$10$xyz"}', 'bcrypt hash'],
  ])('detects %s', (text, label) => {
    expect(findSensitiveData(text)).toContain(label);
  });

  it.each([
    '{"data":{"id":"1","email":"a@b.co"}}',
    '',
    '{"price":"$20"}',
    // A validation error echoing a key the client sent is not a leak:
    '{"error":{"details":[{"path":"body","message":"Unrecognized key: \\"tokenVersion\\""}]}}',
  ])('passes clean output (%j)', (text) => {
    expect(findSensitiveData(text)).toEqual([]);
  });
});

describe('assertNoSensitiveData', () => {
  it('throws with the labels but not the leaked value', () => {
    expect(() => assertNoSensitiveData({ text: '{"passwordHash":"$2b$12$secret"}' })).toThrow(
      'Response leaks sensitive data: passwordHash field, bcrypt hash',
    );
  });

  it('accepts responses without a body', () => {
    expect(() => assertNoSensitiveData({})).not.toThrow();
  });
});

describe('api() wrapper', () => {
  const app = express();
  app.get('/clean', (_req, res) => {
    res.json({ data: { id: '1' } });
  });
  app.get('/leaky', (_req, res) => {
    res.json({ data: { id: '1', passwordHash: '$2b$12$abc' } });
  });
  app.post('/echo', express.json(), (req, res) => {
    res.status(201).json({ data: req.body as unknown });
  });

  it('lets clean responses through', async () => {
    const res = await api(app).get('/clean');
    expect(res.status).toBe(200);
  });

  it('fails the request when the response leaks', async () => {
    await expect(api(app).get('/leaky')).rejects.toThrow('Response leaks sensitive data');
  });

  it('still allows chaining .set() and .send() after the guard', async () => {
    const res = await api(app).post('/echo').set('X-Test', '1').send({ a: 1 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { a: 1 } });
  });
});
