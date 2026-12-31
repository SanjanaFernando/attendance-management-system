import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { getValidated } from '../../middleware/validate.js';
import { listSessionsSchemas, myHistorySchemas } from './attendance.schemas.js';
import {
  type AttendanceSettings,
  checkIn,
  checkOut,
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

  return {
    checkIn: checkInHandler,
    checkOut: checkOutHandler,
    current: currentHandler,
    myHistory: myHistoryHandler,
    list: listHandler,
  };
}
