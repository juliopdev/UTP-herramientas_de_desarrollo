// Adaptador serverless TEMPORAL: monta la app Express dentro de una Netlify Function.
// Se elimina cuando el proyecto pase a Render + Neon (issue #52). En Netlify no hay base en la nube:
// se usa PGlite en memoria, que se re-siembra en cada arranque en frío.
import serverless from 'serverless-http';

let handlerPromise;

async function buildHandler() {
  process.env.PGLITE_DIR = process.env.PGLITE_DIR || 'memory://';
  process.chdir(process.env.LAMBDA_TASK_ROOT || process.cwd()); // la semilla se resuelve relativa al cwd

  // Import dinámico: config.js lee las variables al cargarse, por eso va después de fijarlas.
  const { app } = await import('../../src/app.js');
  const { initDatabase } = await import('../../src/db/index.js');
  await initDatabase();

  // Algunas rutas llegan con el prefijo de la función: se retira para que Express vea la ruta original.
  const strip = (req, _res, next) => {
    req.url = req.url.replace(/^\/\.netlify\/functions\/api/, '') || '/';
    next();
  };
  return serverless((req, res) => strip(req, res, () => app(req, res)));
}

export const handler = async (event, context) => {
  handlerPromise ??= buildHandler();
  return (await handlerPromise)(event, context);
};
