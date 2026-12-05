import { desc, eq, sql } from 'drizzle-orm';
import { db, newId } from '../../db/index.js';
import { reports } from '../../db/schema.js';
import { badRequest } from '../../errors.js';
import { getTenant } from '../tenants/tenants.service.js';

/**
 * Reportes de consumo. El consumo ya no se escribe a mano: se MIDE.
 * - storageMb: tamaño real de los registros JSON de la organización (octet_length en PostgreSQL).
 * - apiCalls: peticiones hechas con la API key de la organización (contador tenants.api_calls).
 */

const round = (n, decimals = 4) => Math.round(n * 10 ** decimals) / 10 ** decimals;

export async function measureUsage(tenantId) {
  const tenant = await getTenant(tenantId);
  const { rows } = await db.execute(sql`
    select count(*)::int as records, coalesce(sum(octet_length(data_json::text)), 0)::bigint as bytes
    from records where tenant_id = ${tenant.id}`);
  const bytes = Number(rows[0].bytes);
  return {
    tenant,
    records: rows[0].records,
    storageBytes: bytes,
    storageMb: round(bytes / (1024 * 1024)),
    apiCalls: tenant.apiCalls
  };
}

export async function listReports(tenantId) {
  const query = db.select().from(reports).orderBy(desc(reports.createdAt));
  return tenantId ? query.where(eq(reports.tenantId, tenantId)) : query;
}

export async function generateReport({ tenantId, title } = {}) {
  const usage = await measureUsage(tenantId);
  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim() : `Consumo al ${new Date().toISOString().slice(0, 10)}`;
  if (cleanTitle.length > 120) throw badRequest('El título admite como máximo 120 caracteres.');
  const report = {
    id: newId('rep'),
    tenantId: usage.tenant.id,
    title: cleanTitle,
    storageMb: usage.storageMb,
    apiCalls: usage.apiCalls,
    status: 'generated',
    createdAt: new Date()
  };
  await db.insert(reports).values(report);
  return report;
}

export async function usageSummary(tenantId) {
  const usage = await measureUsage(tenantId);
  const tenantReports = await listReports(usage.tenant.id);
  return {
    tenantId: usage.tenant.id,
    current: { records: usage.records, storageMb: usage.storageMb, apiCalls: usage.apiCalls },
    summary: {
      totalReports: tenantReports.length,
      lastReportAt: tenantReports[0]?.createdAt ?? null
    }
  };
}

export async function exportReports(tenantId) {
  const tenant = await getTenant(tenantId);
  const tenantReports = await listReports(tenant.id);
  return {
    exportedAt: new Date().toISOString(),
    tenantId: tenant.id,
    tenantName: tenant.name,
    totalRecords: tenantReports.length,
    reports: tenantReports.map(({ id, title, storageMb, apiCalls, status, createdAt }) => ({ id, title, storageMb, apiCalls, status, createdAt }))
  };
}
