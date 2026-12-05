import { pgTable, text, integer, doublePrecision, jsonb, timestamp, unique } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/**
 * Organizaciones (tenants). api_key_hash guarda solo el hash SHA-256 de la clave de API;
 * api_calls cuenta las peticiones hechas con esa clave (consumo medido).
 */
export const tenants = pgTable('tenants', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  subdomain: text('subdomain').notNull().unique(),
  status: text('status').notNull().default('active'),
  plan: text('plan').notNull().default('starter'),
  apiKeyHash: text('api_key_hash'),
  apiCalls: integer('api_calls').notNull().default(0),
  createdAt: createdAt()
});

/**
 * Colecciones dinámicas de cada tenant.
 */
export const collections = pgTable('collections', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  schemaJson: jsonb('schema_json').notNull().default({}),
  createdAt: createdAt()
}, (t) => [unique('collections_tenant_name').on(t.tenantId, t.name)]);

/**
 * Registros no-code: el contenido de cada registro es un documento JSON.
 */
export const records = pgTable('records', {
  id: text('id').primaryKey(),
  collectionId: text('collection_id').notNull().references(() => collections.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  dataJson: jsonb('data_json').notNull(),
  createdAt: createdAt()
});

/**
 * Usuarios y roles de cada tenant: el email es único dentro de la organización.
 */
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('viewer'),
  status: text('status').notNull().default('active'),
  createdAt: createdAt()
}, (t) => [unique('users_tenant_email').on(t.tenantId, t.email)]);

/**
 * Reportes de consumo de cada tenant.
 */
export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  storageMb: doublePrecision('storage_mb').notNull().default(0),
  apiCalls: integer('api_calls').notNull().default(0),
  status: text('status').notNull().default('generated'),
  createdAt: createdAt()
});
