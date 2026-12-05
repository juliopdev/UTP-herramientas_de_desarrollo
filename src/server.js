import { app } from './app.js';
import { config, assertProductionConfig } from './config.js';
import { initDatabase, closeDatabase, dbInfo } from './db/index.js';

try {
  assertProductionConfig();
  await initDatabase();
  console.log(`🗄️  Conectado a ${dbInfo.engine} en ${dbInfo.host}`);
  if (config.usingDefaultPassword) {
    console.warn('⚠️  ADMIN_PASSWORD no está definida: en desarrollo la contraseña del panel es "admin".');
  }
} catch (error) {
  console.error('❌ No se pudo iniciar BaaS Lite:', error.message);
  process.exit(1);
}

const server = app.listen(config.port, () => {
  console.log(`🚀 Servidor BaaS Lite v${config.version} escuchando en el puerto ${config.port}`);
  console.log(`📊 Entorno: ${config.env}`);
});

// Cierre ordenado: la plataforma envía SIGTERM antes de detener el contenedor.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`Recibido ${signal}: cerrando servidor y conexión a la base de datos...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  });
}
