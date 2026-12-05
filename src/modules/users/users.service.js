import { and, desc, eq } from 'drizzle-orm';
import { db, newId } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { config } from '../../config.js';
import { badRequest, conflict, notFound } from '../../errors.js';
import { requireActiveTenant } from '../tenants/tenants.service.js';

/**
 * Usuarios y roles de cada organización.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateRole(role) {
  if (!config.limits.allowedRoles.includes(role)) {
    throw badRequest(`Rol no válido. Usa: ${config.limits.allowedRoles.join(', ')}.`);
  }
  return role;
}

export async function listUsers(tenantId) {
  const query = db.select().from(users).orderBy(desc(users.createdAt));
  return tenantId ? query.where(eq(users.tenantId, tenantId)) : query;
}

export async function createUser(body = {}) {
  const tenant = await requireActiveTenant(body.tenantId);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = validateRole(body.role === undefined || body.role === '' ? 'viewer' : body.role);
  if (name.length < 2 || name.length > 80) throw badRequest('El nombre es obligatorio (2 a 80 caracteres).');
  if (!EMAIL.test(email)) throw badRequest('El email no tiene un formato válido.');

  const [duplicate] = await db.select().from(users)
    .where(and(eq(users.tenantId, tenant.id), eq(users.email, email))).limit(1);
  if (duplicate) throw conflict(`El email ${email} ya está registrado en esta organización.`);

  const user = { id: newId('usr'), tenantId: tenant.id, name, email, role, status: 'active', createdAt: new Date() };
  await db.insert(users).values(user);
  return user;
}

export async function updateUserRole(id, role) {
  validateRole(role);
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw notFound('Usuario no encontrado.');
  await requireActiveTenant(user.tenantId);
  await db.update(users).set({ role }).where(eq(users.id, id));
  return { ...user, role };
}
