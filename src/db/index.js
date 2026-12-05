import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { config } from '../config.js';
import * as schema from './schema.js';

/**
 * Conexión a la base de datos.
 * - Con DATABASE_URL: PostgreSQL (Neon en la nube) mediante node-postgres.
 * - Sin ella: PGlite, un Postgres embebido que guarda los datos en PGLITE_DIR
 *   (o en memoria con "memory://", como en las pruebas).
 * Ambos usan el mismo esquema y el mismo SQL.
 *
 * `db` se asigna en initDatabase(): los módulos que lo importan ven el valor actualizado.
 */
export let db = null;
export const dbInfo = { engine: 'sin conectar', host: '' };
let rawExec = null; // ejecuta SQL con varias sentencias (DDL)
let closeFn = async () => {};

// Tablas e índices: idempotente, se ejecuta en cada arranque.
const DDL = `
  CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subdomain TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active',
    plan TEXT NOT NULL DEFAULT 'starter',
    api_key_hash TEXT,
    api_calls INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS collections (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT collections_tenant_name UNIQUE (tenant_id, name)
  );

  CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    data_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT users_tenant_email UNIQUE (tenant_id, email)
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    storage_mb DOUBLE PRECISION NOT NULL DEFAULT 0,
    api_calls INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'generated',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS records_collection_idx ON records (collection_id);
  CREATE INDEX IF NOT EXISTS records_tenant_idx ON records (tenant_id);
`;

// Identificadores únicos con prefijo legible (tenant-…, usr-…): evitan los choques de Date.now().
export function newId(prefix) {
  return `${prefix}-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

async function connect() {
  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5, idleTimeoutMillis: 30_000 });
    const { drizzle } = await import('drizzle-orm/node-postgres');
    db = drizzle(pool, { schema });
    rawExec = (text) => pool.query(text);
    closeFn = () => pool.end();
    dbInfo.engine = 'PostgreSQL';
    dbInfo.host = new URL(config.databaseUrl).hostname; // solo el host: nunca credenciales
    return;
  }
  // Import dinámico: en producción (con DATABASE_URL) no se carga el WASM de PGlite.
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const dir = config.pgliteDir;
  if (!dir.startsWith('memory://')) fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  db = drizzle(client, { schema });
  rawExec = (text) => client.exec(text);
  closeFn = () => client.close();
  dbInfo.engine = 'PGlite (Postgres local)';
  dbInfo.host = dir;
}

export async function initDatabase() {
  if (db) return db;
  await connect();
  await rawExec(DDL);
  await seedDatabaseIfEmpty();
  return db;
}

// Comprueba la conexión de verdad (lo usa /api/health).
export async function pingDatabase() {
  const start = Date.now();
  await db.execute(sql`select 1`);
  return Date.now() - start;
}

export async function databaseSizeBytes() {
  const { rows } = await db.execute(sql`select pg_database_size(current_database())::bigint as size`);
  return Number(rows[0]?.size || 0);
}

export async function closeDatabase() {
  await closeFn();
  db = null;
}

// Siembra los datos de ejemplo de data/initialData.json solo si la base está vacía.
async function seedDatabaseIfEmpty() {
  const { rows } = await db.execute(sql`select count(*)::int as total from tenants`);
  if (rows[0].total > 0) return;

  const seedPath = path.resolve('data', 'initialData.json');
  if (!fs.existsSync(seedPath)) return;
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const when = (x) => (x.createdAt ? new Date(x.createdAt) : new Date());

  await db.transaction(async (tx) => {
    for (const t of seed.tenants || []) {
      await tx.insert(schema.tenants).values({ id: t.id, name: t.name, subdomain: t.subdomain, status: t.status, plan: t.plan, createdAt: when(t) });
    }
    for (const c of seed.collections || []) {
      await tx.insert(schema.collections).values({ id: c.id, tenantId: c.tenantId, name: c.name, schemaJson: c.schema || {}, createdAt: when(c) });
    }
    for (const r of seed.records || []) {
      await tx.insert(schema.records).values({ id: r.id, collectionId: r.collectionId, tenantId: r.tenantId, dataJson: r.data, createdAt: when(r) });
    }
    for (const u of seed.users || []) {
      await tx.insert(schema.users).values({ id: u.id, tenantId: u.tenantId, name: u.name, email: u.email, role: u.role, status: u.status, createdAt: when(u) });
    }
    for (const r of seed.reports || []) {
      await tx.insert(schema.reports).values({ id: r.id, tenantId: r.tenantId, title: r.title, storageMb: r.storageMb, apiCalls: r.apiCalls, status: r.status, createdAt: when(r) });
    }
  });
  console.log('✅ Base de datos sembrada con los datos de ejemplo de data/initialData.json');
}
