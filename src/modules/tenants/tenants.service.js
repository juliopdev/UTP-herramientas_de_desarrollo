import { desc, eq, sql } from 'drizzle-orm';
import { db, newId } from '../../db/index.js';
import { tenants } from '../../db/schema.js';
import { config } from '../../config.js';
import { generateApiKey } from '../../auth.js';
import { badRequest, conflict, forbidden, notFound } from '../../errors.js';

/**
 * Reglas de negocio de las organizaciones (tenants). Las usan la API REST y las páginas SSR,
 * y los demás módulos usan requireActiveTenant() antes de escribir datos de una organización.
 */

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/;

// El hash de la API key nunca sale del servidor
export const toPublicTenant = ({ apiKeyHash, ...tenant }) => ({ ...tenant, hasApiKey: Boolean(apiKeyHash) });

export async function listTenants() {
  return db.select().from(tenants).orderBy(desc(tenants.createdAt));
}

export async function getTenant(id) {
  if (!id || typeof id !== 'string') throw badRequest('tenantId es obligatorio.');
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) throw notFound(`La organización ${id} no existe.`);
  return tenant;
}

// Para escribir datos de una organización: debe existir (404) y estar activa (403).
export async function requireActiveTenant(id) {
  const tenant = await getTenant(id);
  if (tenant.status !== 'active') throw forbidden(`La organización ${tenant.name} está suspendida.`);
  return tenant;
}

function validateNewTenant(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const subdomain = typeof body.subdomain === 'string' ? body.subdomain.trim() : '';
  const plan = body.plan === undefined || body.plan === '' ? 'starter' : body.plan;
  if (name.length < 2 || name.length > 80) throw badRequest('El nombre es obligatorio (2 a 80 caracteres).');
  if (!SUBDOMAIN.test(subdomain)) {
    throw badRequest('Subdominio inválido: usa minúsculas, números y guiones (3 a 32 caracteres).');
  }
  if (!config.limits.allowedPlans.includes(plan)) {
    throw badRequest(`Plan no válido. Usa: ${config.limits.allowedPlans.join(', ')}.`);
  }
  return { name, subdomain, plan };
}

// Crea la organización y devuelve su API key en claro (única vez que se muestra).
export async function createTenant(body) {
  const data = validateNewTenant(body);
  const [{ total }] = (await db.execute(sql`select count(*)::int as total from tenants`)).rows;
  if (total >= config.limits.maxTenants) {
    throw conflict(`Se alcanzó el límite de ${config.limits.maxTenants} organizaciones.`);
  }
  const [existing] = await db.select().from(tenants).where(eq(tenants.subdomain, data.subdomain)).limit(1);
  if (existing) throw conflict('El subdominio ya está en uso.');

  const { key, hash } = generateApiKey();
  const tenant = { id: newId('tenant'), ...data, status: 'active', apiCalls: 0, createdAt: new Date() };
  await db.insert(tenants).values({ ...tenant, apiKeyHash: hash });
  return { tenant: { ...tenant, hasApiKey: true }, apiKey: key };
}

// La clave anterior deja de funcionar en el acto
export async function regenerateApiKey(id) {
  const tenant = await getTenant(id);
  const { key, hash } = generateApiKey();
  await db.update(tenants).set({ apiKeyHash: hash }).where(eq(tenants.id, tenant.id));
  return key;
}

export async function toggleTenantStatus(id) {
  const tenant = await getTenant(id);
  const status = tenant.status === 'active' ? 'suspended' : 'active';
  await db.update(tenants).set({ status }).where(eq(tenants.id, tenant.id));
  return status;
}
