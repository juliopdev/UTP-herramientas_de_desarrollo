import { and, desc, eq, sql } from 'drizzle-orm';
import { db, newId } from '../../db/index.js';
import { collections, records } from '../../db/schema.js';
import { config } from '../../config.js';
import { badRequest, conflict, forbidden, notFound } from '../../errors.js';
import { requireActiveTenant } from '../tenants/tenants.service.js';

/**
 * Datos dinámicos: colecciones y registros JSON de cada organización.
 * `scopeTenantId` es el tenant de la API key: si viene, solo se accede a lo de esa organización.
 */

const COLLECTION_NAME = /^[A-Za-z0-9_-]{2,40}$/;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function listCollections(tenantId) {
  const query = db.select().from(collections).orderBy(desc(collections.createdAt));
  return tenantId ? query.where(eq(collections.tenantId, tenantId)) : query;
}

// Cantidad de registros por colección de una organización: { [collectionId]: total }
export async function countRecordsByCollection(tenantId) {
  const { rows } = await db.execute(sql`
    select collection_id as id, count(*)::int as total from records where tenant_id = ${tenantId} group by collection_id`);
  return Object.fromEntries(rows.map((r) => [r.id, r.total]));
}

export async function getCollection(id, scopeTenantId) {
  const [col] = await db.select().from(collections).where(eq(collections.id, id)).limit(1);
  if (!col) throw notFound('Colección no encontrada.');
  if (scopeTenantId && col.tenantId !== scopeTenantId) throw forbidden('La colección pertenece a otra organización.');
  return col;
}

export async function createCollection({ tenantId, name, schema } = {}) {
  const tenant = await requireActiveTenant(tenantId);
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!COLLECTION_NAME.test(cleanName)) {
    throw badRequest('Nombre de colección inválido: 2 a 40 letras, números, guiones o guiones bajos.');
  }
  if (schema !== undefined && schema !== '' && !isPlainObject(schema)) throw badRequest('schema debe ser un objeto JSON.');
  const [duplicate] = await db.select().from(collections)
    .where(and(eq(collections.tenantId, tenant.id), eq(collections.name, cleanName))).limit(1);
  if (duplicate) throw conflict(`La organización ya tiene una colección llamada ${cleanName}.`);

  const col = { id: newId('col'), tenantId: tenant.id, name: cleanName, schemaJson: isPlainObject(schema) ? schema : {}, createdAt: new Date() };
  await db.insert(collections).values(col);
  return col;
}

export async function deleteCollection(id, scopeTenantId) {
  const col = await getCollection(id, scopeTenantId);
  await db.delete(collections).where(eq(collections.id, col.id)); // sus registros se borran en cascada
  return col;
}

export async function listRecords(collectionId, scopeTenantId) {
  const col = await getCollection(collectionId, scopeTenantId);
  return db.select().from(records).where(eq(records.collectionId, col.id)).orderBy(desc(records.createdAt));
}

// El tenant del registro es siempre el dueño de la colección
export async function insertRecord(collectionId, data, scopeTenantId) {
  const col = await getCollection(collectionId, scopeTenantId);
  await requireActiveTenant(col.tenantId);
  if (!isPlainObject(data) || Object.keys(data).length === 0) {
    throw badRequest('data debe ser un objeto JSON con al menos un campo, por ejemplo {"sku": "A1"}.');
  }
  const [{ total }] = (await db.execute(
    sql`select count(*)::int as total from records where tenant_id = ${col.tenantId}`
  )).rows;
  if (total >= config.limits.maxRecordsPerTenant) {
    throw conflict(`La organización alcanzó el límite de ${config.limits.maxRecordsPerTenant} registros.`);
  }
  const rec = { id: newId('rec'), collectionId: col.id, tenantId: col.tenantId, dataJson: data, createdAt: new Date() };
  await db.insert(records).values(rec);
  return rec;
}

export async function deleteRecord(collectionId, recordId, scopeTenantId) {
  const col = await getCollection(collectionId, scopeTenantId);
  const deleted = await db.delete(records)
    .where(and(eq(records.id, recordId), eq(records.collectionId, col.id)))
    .returning({ id: records.id });
  if (deleted.length === 0) throw notFound('Registro no encontrado en esta colección.');
  return deleted[0];
}
