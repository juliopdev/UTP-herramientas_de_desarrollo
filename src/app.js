import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './routes.js';
import { authRouter, authenticate } from './auth.js';
import { pgCode } from './errors.js';
import { pagesRouter, pageLocals } from './pages/pages.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// La app se construye aquí y se exporta: server.js la pone a escuchar y los tests la levantan en un puerto libre.
export const app = express();

// Detrás del proxy de la plataforma (Render): permite leer la IP real y emitir la cookie Secure
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Middlewares globales
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configuración de motor de vistas EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));

// Servir archivos estáticos
app.use(express.static(path.join(__dirname, '..', 'public')));

// Middleware de Métricas del Superadmin (JULIO PARIONA)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[METRICS] ${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Inicio y cierre de sesión (públicos) y, a partir de aquí, todo exige sesión o API key
app.use('/', authRouter);
app.use(authenticate);
app.use(pageLocals);

// Cargar rutas: API REST y páginas SSR del panel
app.use('/', apiRouter);
app.use('/', pagesRouter);

// 404: JSON en la API y página propia en el resto
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ success: false, error: `Ruta no encontrada: ${req.method} ${req.path}` });
  }
  res.status(404).render('error', { title: '404 - No encontrado', status: 404, message: 'La página que buscas no existe.' });
});

// Manejador central de errores: el detalle queda en el log del servidor; el cliente recibe un mensaje genérico
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Restricciones de PostgreSQL: único duplicado → 409; referencia inexistente → 404
  const code = pgCode(err);
  if (code === '23505') err = Object.assign(new Error('Ya existe un registro con esos datos.'), { status: 409 });
  if (code === '23503') err = Object.assign(new Error('El registro relacionado no existe.'), { status: 404 });
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
  const message = status === 400 && err.type === 'entity.parse.failed'
    ? 'El cuerpo de la petición no es un JSON válido.'
    : status < 500 ? err.message : 'Error interno del servidor.';
  if (req.path.startsWith('/api/')) return res.status(status).json({ success: false, error: message });
  res.status(status).render('error', { title: `${status} - Error`, status, message });
});
