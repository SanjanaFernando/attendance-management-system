import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { api } from '../helpers/api.js';
import { testConfig } from '../helpers/config.js';
import { useTestDatabase } from '../helpers/db.js';

useTestDatabase();

describe('GET /api/v1/health (in-memory MongoDB connected)', () => {
  it('returns 200 with status "ok" and db "up"', async () => {
    const res = await api(createApp(testConfig())).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { status: 'ok', db: 'up', time: expect.any(String) as string },
    });
  });
});
