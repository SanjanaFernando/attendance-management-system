import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import {
  type AttendanceSettings,
  checkIn,
  checkOut,
  getCurrentAttendance,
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

  return { checkIn: checkInHandler, checkOut: checkOutHandler, current: currentHandler };
}
