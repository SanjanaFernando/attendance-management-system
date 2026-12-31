import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { testConfig } from '../helpers/config.js';

// Simulates a reachable database. Replaced by a real in-memory MongoDB check in T05.
vi.mock('../../src/db/connect.js', () => ({
  pingDatabase: vi.fn(() => Promise.resolve(true)),
}));

describe('GET /api/v1/health (database reachable)', () => {
  it('returns 200 with status "ok" and db "up"', async () => {
    const res = await request(createApp(testConfig())).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { status: 'ok', db: 'up', time: expect.any(String) as string },
    });
  });
});
