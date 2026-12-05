import { db, newId } from '../../db/index.js';
import { tenants } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { desc } from 'drizzle-orm';
import { generateApiKey } from '../../auth.js';

// El hash de la API key nunca sale del servidor
const toPublic = ({ apiKeyHash, ...tenant }) => ({ ...tenant, hasApiKey: Boolean(apiKeyHash) });

export const tenantsController = {
  // Listar todos los tenants
  async list(req, res, next) {
    try {
      const allTenants = await db.select().from(tenants).orderBy(desc(tenants.createdAt));
      res.json({ success: true, data: allTenants.map(toPublic) });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Obtener tenant por ID
  async getById(req, res, next) {
    try {
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, req.params.id)).limit(1);
      if (!tenant) return res.status(404).json({ success: false, message: 'Tenant no encontrado' });
      res.json({ success: true, data: toPublic(tenant) });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Crear nuevo tenant (Base inicial)
  async create(req, res, next) {
    try {
      const { name, subdomain, plan } = req.body;
      // Subdominio: minúsculas, números y guiones; 3 a 32 caracteres; sin guion al inicio ni al final
      if (subdomain !== undefined && !/^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/.test(subdomain)) {
        return res.status(400).json({ success: false, message: 'Subdominio inválido: usa minúsculas, números y guiones (3 a 32 caracteres).' });
      }
      const newTenant = {
        id: newId('tenant'),
        name: name || 'Nueva Organización',
        subdomain: subdomain || `sub-${Date.now()}`,
        status: 'active',
        plan: plan || 'starter',
        createdAt: new Date()
      }
      const [existing] = await db.select().from(tenants).where(eq(tenants.subdomain, newTenant.subdomain)).limit(1);
      if (existing) {
        return res.status(400).json({ success: false, message: 'El subdominio ya está en uso' });
      };
      // La API key se entrega una sola vez, al crear; en la base queda solo su hash
      const { key, hash } = generateApiKey();
      await db.insert(tenants).values({ ...newTenant, apiKeyHash: hash });
      res.status(201).json({ success: true, data: { ...newTenant, hasApiKey: true }, apiKey: key });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Generar una API key nueva: la anterior deja de funcionar en el acto
  async regenerateApiKey(req, res, next) {
    try {
      const [current] = await db.select().from(tenants).where(eq(tenants.id, req.params.id)).limit(1);
      if (!current) return res.status(404).json({ success: false, message: 'Tenant no encontrado' });
      const { key, hash } = generateApiKey();
      await db.update(tenants).set({ apiKeyHash: hash }).where(eq(tenants.id, current.id));
      res.json({ success: true, apiKey: key, message: 'Guarda esta clave: no se volverá a mostrar.' });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Cambiar estado activo / suspendido
  async toggleStatus(req, res, next) {
    try {
      const { id } = req.params;
      const [current] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!current) return res.status(404).json({ success: false, message: 'No encontrado' });
      const nextStatus = current.status === 'active' ? 'suspended' : 'active';
      await db.update(tenants).set({ status: nextStatus }).where(eq(tenants.id, id));
      res.json({ success: true, message: `Estado cambiado a ${nextStatus}` });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },
};
