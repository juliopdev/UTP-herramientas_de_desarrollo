import { Router } from 'express';
import { config } from '../config.js';
import { dbInfo } from '../db/index.js';
import { handle } from '../errors.js';
import { listTenants, getTenant, toPublicTenant } from '../modules/tenants/tenants.service.js';
import { listUsers } from '../modules/users/users.service.js';
import { listCollections, countRecordsByCollection, getCollection, listRecords } from '../modules/data/data.service.js';
import { listReports, measureUsage } from '../modules/reports/reports.service.js';

/**
 * Páginas SSR del panel del superadmin. Usan los mismos servicios que la API REST,
 * así las reglas de negocio están en un solo lugar. Los formularios de cada página
 * envían a la API (public/js/app.js) y la página se vuelve a renderizar con los datos nuevos.
 */
export const pagesRouter = Router();

// Datos comunes del layout: navbar (selector de organización y motor), footer y ruta activa
export const pageLocals = handle(async (req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || !req.admin) return next();
  res.locals.navTenants = await listTenants();
  res.locals.dbEngine = dbInfo.engine;
  res.locals.appVersion = config.version;
  res.locals.currentPath = req.path;
  next();
});

// Listado de organizaciones con alta, suspensión y reactivación
pagesRouter.get('/tenants', handle(async (req, res) => {
  const tenants = (await listTenants()).map(toPublicTenant);
  res.render('pages/tenants', { title: 'Organizaciones - BaaS Lite', tenants, plans: config.limits.allowedPlans });
}));

// Detalle de una organización: consumo, API key, usuarios, colecciones y reportes
pagesRouter.get('/tenants/:id', handle(async (req, res) => {
  const tenant = toPublicTenant(await getTenant(req.params.id));
  const [usage, users, collections, recordCounts, reports] = await Promise.all([
    measureUsage(tenant.id),
    listUsers(tenant.id),
    listCollections(tenant.id),
    countRecordsByCollection(tenant.id),
    listReports(tenant.id)
  ]);
  res.locals.currentTenantId = tenant.id;
  res.render('pages/tenant', {
    title: `${tenant.name} - BaaS Lite`,
    tenant,
    usage,
    users,
    collections,
    recordCounts,
    reports,
    roles: config.limits.allowedRoles,
    limits: config.limits,
    publicUrl: `${req.protocol}://${req.get('host')}`
  });
}));

// Registros de una colección: tabla, alta con JSON y borrado
pagesRouter.get('/collections/:id', handle(async (req, res) => {
  const collection = await getCollection(req.params.id);
  const [tenant, records] = await Promise.all([getTenant(collection.tenantId), listRecords(collection.id)]);
  res.locals.currentTenantId = tenant.id;
  res.render('pages/collection', {
    title: `${collection.name} · ${tenant.name} - BaaS Lite`,
    collection,
    tenant: toPublicTenant(tenant),
    records,
    publicUrl: `${req.protocol}://${req.get('host')}`
  });
}));
