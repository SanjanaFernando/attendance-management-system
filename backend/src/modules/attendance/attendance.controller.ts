import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { getValidated } from '../../middleware/validate.js';
import { forceCloseSchemas, listSessionsSchemas, myHistorySchemas } from './attendance.schemas.js';
import {
  type AttendanceSettings,
  checkIn,
  checkOut,
  forceCloseSession,
  getCurrentAttendance,
  listMySessions,
  listSessions,
} from './attendance.service.js';

export function createAttendanceController(settings: AttendanceSettings) {
  const checkInHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    res.status(201).json({ data: await checkIn(userId, settings) });
  };

  const checkOutHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    res.json({ data: await checkOut(userId) });
  };

  const currentHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    res.json({ data: await getCurrentAttendance(userId, settings) });
  };

  const myHistoryHandler: RequestHandler = async (req, res) => {
    const { userId } = requireAuth(req);
    const { query } = getValidated(req, myHistorySchemas);
    res.json(await listMySessions(userId, query, settings));
  };

  const listHandler: RequestHandler = async (req, res) => {
    const { query } = getValidated(req, listSessionsSchemas);
    res.json(await listSessions(query, settings));
  };

  const forceCloseHandler: RequestHandler = async (req, res) => {
    const { params } = getValidated(req, forceCloseSchemas);
    const { userId } = requireAuth(req);
    res.json({ data: await forceCloseSession(params.sessionId, { userId }) });
  };

  return {
    forceClose: forceCloseHandler,
    checkIn: checkInHandler,
    checkOut: checkOutHandler,
    current: currentHandler,
    myHistory: myHistoryHandler,
    list: listHandler,
  };
}
