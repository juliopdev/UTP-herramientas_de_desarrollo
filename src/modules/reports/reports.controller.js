import { db, newId } from '../../db/index.js';
import { reports } from '../../db/schema.js';
import { eq } from 'drizzle-orm';

export const reportsController = {
  // Listar reportes
  async list(req, res, next) {
    try {
      const allReports = await db.select().from(reports);
      res.json({ success: true, data: allReports });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Generar reporte
  async generate(req, res, next) {
    try {
      const { tenantId, title, storageMb, apiCalls } = req.body;
      const storage = Number(storageMb);
      const calls = Number(apiCalls);
      if (!Number.isFinite(storage) || storage < 0 || !Number.isInteger(calls) || calls < 0) {
        return res.status(400).json({ success: false, message: 'storageMb y apiCalls son obligatorios y deben ser números positivos.' });
      }
      const newReport = {
        id: newId('rep'),
        tenantId: tenantId || 'tenant-001',
        title: title || 'Reporte de Actividad',
        storageMb: storage,
        apiCalls: calls,
        status: 'generated',
        createdAt: new Date()
      };
      await db.insert(reports).values(newReport);
      res.status(201).json({ success: true, data: newReport });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Resumen de consumo
  async getUsageSummary(req, res, next) {
    try {
      const { tenantId } = req.params;
      const tenantReps = await db.select().from(reports).where(eq(reports.tenantId, tenantId));
      const totalStorage = tenantReps.reduce((acc, r) => acc + (r.storageMb || 0), 0);
      const totalCalls = tenantReps.reduce((acc, r) => acc + (r.apiCalls || 0), 0);
      res.json({
        success: true,
        tenantId,
        summary: { totalReports: tenantReps.length, totalStorageMb: totalStorage, totalApiCalls: totalCalls }
      });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Exportar reporte en JSON estructurado
  async exportJson(req, res, next) {
    try {
      const { tenantId } = req.params;
      const tenantReps = await db.select().from(reports).where(eq(reports.tenantId, tenantId));
      if (tenantReps.length === 0) {
        return res.status(404).json({ success: false, error: 'No se encontraron reportes para este tenant.' });
      }
      const exportData = {
        exportedAt: new Date().toISOString(),
        tenantId,
        totalRecords: tenantReps.length,
        reports: tenantReps.map(r => ({
          id: r.id,
          title: r.title,
          storageMb: r.storageMb,
          apiCalls: r.apiCalls,
          status: r.status,
          createdAt: r.createdAt
        }))
      };
      res.setHeader('Content-Disposition', `attachment; filename="reports-${tenantId}.json"`);
      res.setHeader('Content-Type', 'application/json');
      res.json(exportData);
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },
};
