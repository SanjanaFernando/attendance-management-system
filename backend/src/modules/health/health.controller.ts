import type { RequestHandler } from 'express';
import { pingDatabase } from '../../db/connect.js';

export const getHealth: RequestHandler = async (_req, res) => {
  const dbUp = await pingDatabase();
  res.status(dbUp ? 200 : 503).json({
    data: {
      status: dbUp ? 'ok' : 'degraded',
      db: dbUp ? 'up' : 'down',
      time: new Date().toISOString(),
    },
  });
};
