import { db, dbInfo, pingDatabase, databaseSizeBytes } from '../../db/index.js';
import { tenants, users, collections, reports } from '../../db/schema.js';
import { config } from '../../config.js';

export const ownerController = {
  // Renderizar la vista principal del dashboard
  async renderDashboard(req, res) {
    try {
      const allTenants = await db.select().from(tenants);
      const allUsers = await db.select().from(users);
      const allReports = await db.select().from(reports);
      const allCollections = await db.select().from(collections);

      const stats = {
        totalTenants: allTenants.length,
        totalUsers: allUsers.length,
        totalReports: allReports.length,
        activeTenants: allTenants.filter(t => t.status === 'active').length,
        systemStatus: 'Óptimo',
        dbEngine: dbInfo.engine,
        dbHost: dbInfo.host,
        version: config.version
      };

      res.render('index', {
        title: 'Panel Superadmin - BaaS Lite',
        currentModule: 'owner',
        stats,
        tenants: allTenants,
        users: allUsers,
        reports: allReports,
        collections: allCollections
      });
    } catch (error) {
      console.error('Error en renderDashboard:', error);
      res.status(500).send('Error interno del servidor');
    }
  },

  // Endpoint de salud del sistema / API de estado
  async getHealth(req, res) {
    try {
      const allTenants = await db.select().from(tenants);
      const allUsers = await db.select().from(users);
      const allReports = await db.select().from(reports);
      const allCollections = await db.select().from(collections);
      // Conexión comprobada con una consulta real y tamaño medido por PostgreSQL
      const latencyMs = await pingDatabase();
      const dbSizeBytes = await databaseSizeBytes();
      // Cálculo de tiempo activo formateado
      const uptimeSeconds = Math.floor(process.uptime());
      const hours = Math.floor(uptimeSeconds / 3600);
      const minutes = Math.floor((uptimeSeconds % 3600) / 60);
      const seconds = uptimeSeconds % 60;
      const uptimeFormatted = `${hours}h ${minutes}m ${seconds}s`;
      // Métricas globales del sistema
      const activeTenantsCount = allTenants.filter(t => t.status === 'active').length;
      const activeUsersCount   = allUsers.filter(u => u.status === 'active').length;
      res.json({
        status: 'ok',
        appName: config.appName,
        version: config.version,
        environment: config.env,
        timestamp: new Date().toISOString(),
        uptime: {
          seconds: uptimeSeconds,
          formatted: uptimeFormatted
        },
        database: { status: 'connected', engine: dbInfo.engine, latencyMs },
        metrics: {
          totalTenants: allTenants.length,
          activeTenants: activeTenantsCount,
          totalUsers: allUsers.length,
          activeUsers: activeUsersCount,
          totalReports: allReports.length,
          totalCollections: allCollections.length,
          dbSizeKb: Math.round(dbSizeBytes / 1024)
        }
      });
    } catch (error) {
      console.error('Error en /api/health:', error);
      res.status(503).json({ status: 'error', database: { status: 'unavailable' } });
    }
  }
};
