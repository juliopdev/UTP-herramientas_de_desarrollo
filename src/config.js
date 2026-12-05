/**
 * config.js - Configuración global de la plataforma BaaS Lite.
 * Todo valor sensible llega por variables de entorno: nunca se escribe en el código.
 */
// La versión se toma de package.json: así /api/health y el dashboard siempre muestran la versión publicada
import pkg from '../package.json' with { type: 'json' };

const env = process.env.NODE_ENV || 'development';

export const config = {
  port: Number(process.env.PORT) || 3000,
  env,
  isProduction: env === 'production',
  appName: 'BaaS Lite Platform',
  version: pkg.version,

  // Base de datos: con DATABASE_URL se usa PostgreSQL (Neon en la nube);
  // sin ella, PGlite (Postgres embebido) guarda los datos en PGLITE_DIR.
  databaseUrl: process.env.DATABASE_URL || '',
  pgliteDir: process.env.PGLITE_DIR || './data/pglite',

  // Configuración de límites y capacidades de módulos
  limits: {
    maxTenants: 50,
    maxRecordsPerTenant: 1000,
    defaultPageSize: 10,
    maxReportsPerTenant: 100,
    storageLimitMb: 500,
    allowedRoles: ['admin', 'editor', 'viewer'],
    allowedPlans: ['starter', 'pro', 'enterprise']
  }
};

// En producción la base de datos en la nube es obligatoria: sin ella los datos se perderían.
export function assertProductionConfig() {
  const missing = [];
  if (config.isProduction && !config.databaseUrl) missing.push('DATABASE_URL');
  if (missing.length) {
    throw new Error(`Faltan variables de entorno obligatorias en producción: ${missing.join(', ')}`);
  }
}
