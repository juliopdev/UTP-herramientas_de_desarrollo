import { handle } from '../../errors.js';
import { listReports, generateReport, usageSummary, exportReports } from './reports.service.js';

// Controladores de la API: las reglas y la medición viven en reports.service.js
export const reportsController = {
  list: handle(async (req, res) => {
    res.json({ success: true, data: await listReports(req.query.tenantId) });
  }),

  // storageMb y apiCalls se miden; si el cliente los envía, se ignoran
  generate: handle(async (req, res) => {
    res.status(201).json({ success: true, data: await generateReport(req.body) });
  }),

  getUsageSummary: handle(async (req, res) => {
    res.json({ success: true, ...(await usageSummary(req.params.tenantId)) });
  }),

  exportJson: handle(async (req, res) => {
    const data = await exportReports(req.params.tenantId);
    res.setHeader('Content-Disposition', `attachment; filename="reports-${data.tenantId}.json"`);
    res.json(data);
  })
};
