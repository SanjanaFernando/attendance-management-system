import type { RequestHandler } from 'express';
import { getValidated } from '../../middleware/validate.js';
import { attendanceSummarySchemas } from './reports.schemas.js';
import { getAttendanceSummary, type ReportSettings } from './reports.service.js';

export function createReportsController(settings: ReportSettings) {
  const attendanceSummary: RequestHandler = async (req, res) => {
    const { query } = getValidated(req, attendanceSummarySchemas);
    res.json(await getAttendanceSummary(query, settings));
  };

  return { attendanceSummary };
}
