import type { RequestHandler } from 'express';
import { getValidated } from '../../middleware/validate.js';
import { attendanceSummarySchemas, summaryExportSchemas } from './reports.schemas.js';
import {
  exportAttendanceSummaryCsv,
  getAttendanceSummary,
  getTodayOverview,
  type ReportSettings,
} from './reports.service.js';

export function createReportsController(settings: ReportSettings) {
  const attendanceSummary: RequestHandler = async (req, res) => {
    const { query } = getValidated(req, attendanceSummarySchemas);
    res.json(await getAttendanceSummary(query, settings));
  };

  const today: RequestHandler = async (_req, res) => {
    res.json({ data: await getTodayOverview(settings) });
  };

  const exportSummary: RequestHandler = async (req, res) => {
    const { query } = getValidated(req, summaryExportSchemas);
    const { filename, csv } = await exportAttendanceSummaryCsv(query, settings);
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      // The filename is built from validated dates only, so it needs no escaping.
      .set('Content-Disposition', `attachment; filename="${filename}"`)
      // Personal data: never cached by browsers or proxies.
      .set('Cache-Control', 'no-store')
      .send(csv);
  };

  return { attendanceSummary, exportSummary, today };
}
