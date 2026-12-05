import { handle } from '../../errors.js';
import {
  listTenants, getTenant, createTenant, regenerateApiKey, toggleTenantStatus, toPublicTenant
} from './tenants.service.js';

// Controladores de la API: solo traducen HTTP ↔ servicio; las reglas viven en tenants.service.js
export const tenantsController = {
  list: handle(async (req, res) => {
    res.json({ success: true, data: (await listTenants()).map(toPublicTenant) });
  }),

  getById: handle(async (req, res) => {
    res.json({ success: true, data: toPublicTenant(await getTenant(req.params.id)) });
  }),

  // La API key se entrega una sola vez, al crear; en la base queda solo su hash
  create: handle(async (req, res) => {
    const { tenant, apiKey } = await createTenant(req.body);
    res.status(201).json({ success: true, data: tenant, apiKey });
  }),

  regenerateApiKey: handle(async (req, res) => {
    const apiKey = await regenerateApiKey(req.params.id);
    res.json({ success: true, apiKey, message: 'Guarda esta clave: no se volverá a mostrar.' });
  }),

  toggleStatus: handle(async (req, res) => {
    const status = await toggleTenantStatus(req.params.id);
    res.json({ success: true, status, message: `Estado cambiado a ${status}` });
  })
};
