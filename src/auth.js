/**
 * auth.js - Seguridad mínima de BaaS Lite.
 *
 * 1. Superadmin: inicia sesión en /login con ADMIN_PASSWORD y recibe una cookie firmada con HMAC
 *    (SESSION_SECRET). La cookie es HttpOnly, SameSite=Lax y Secure en producción.
 * 2. Tenants: cada organización tiene una API key. Se envía en el encabezado `x-api-key` y solo da
 *    acceso a /api/data de su propia organización. En la base se guarda únicamente su hash SHA-256.
 * Rutas públicas: /login, /api/health y los archivos estáticos.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import { config } from './config.js';
import { db } from './db/index.js';
import { tenants } from './db/schema.js';

const COOKIE = 'baas_session';
// Sin SESSION_SECRET (solo en desarrollo) se genera una clave por arranque: las sesiones no sobreviven al reinicio.
const secret = config.sessionSecret || randomBytes(32).toString('hex');

const sha256 = (text) => createHash('sha256').update(String(text)).digest();
const sign = (payload) => createHmac('sha256', secret).update(payload).digest('base64url');

// Comparación en tiempo constante: se comparan los hash para que ambos lados tengan el mismo largo.
function safeEqual(a, b) {
  return timingSafeEqual(sha256(a), sha256(b));
}

// ── API keys de los tenants ──────────────────────────────────────────────────
export const hashApiKey = (key) => sha256(key).toString('hex');

// Genera una clave nueva: se muestra una sola vez y en la base queda solo su hash.
export function generateApiKey() {
  const key = `bl_${randomBytes(24).toString('base64url')}`;
  return { key, hash: hashApiKey(key) };
}

// ── Sesión del superadmin ────────────────────────────────────────────────────
function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function createSessionToken() {
  const payload = `admin.${Date.now() + config.sessionHours * 3600_000}`;
  return `${payload}.${sign(payload)}`;
}

function isValidSession(token) {
  if (!token) return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  if (!safeEqual(token.slice(i + 1), sign(payload))) return false; // firma alterada
  const expires = Number(payload.split('.')[1]);
  return Number.isFinite(expires) && expires > Date.now(); // sesión vencida
}

function cookieOptions(maxAgeSeconds) {
  return [
    `Path=/`, 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`,
    ...(config.isProduction ? ['Secure'] : [])
  ].join('; ');
}

// Límite simple de intentos de inicio de sesión: 5 fallos por IP cada 15 minutos.
const attempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000;

function tooManyAttempts(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= MAX_ATTEMPTS;
}

function registerFailure(ip) {
  if (attempts.size > 1000) { // limpieza de entradas vencidas para que el mapa no crezca sin límite
    for (const [key, value] of attempts) if (value.resetAt < Date.now()) attempts.delete(key);
  }
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) attempts.set(ip, { count: 1, resetAt: Date.now() + WINDOW_MS });
  else entry.count += 1;
}

// Solo se redirige a rutas internas: evita usar /login como trampolín hacia otro sitio.
const safeNext = (next) => (typeof next === 'string' && /^\/(?!\/)/.test(next) ? next : '/');

export const authRouter = Router();

authRouter.get('/login', (req, res) => {
  if (isValidSession(parseCookies(req.headers.cookie)[COOKIE])) return res.redirect(safeNext(req.query.next));
  res.render('login', { title: 'Iniciar sesión - BaaS Lite', error: null, next: safeNext(req.query.next) });
});

authRouter.post('/login', (req, res) => {
  const next = safeNext(req.body?.next);
  if (tooManyAttempts(req.ip)) {
    return res.status(429).render('login', { title: 'Iniciar sesión - BaaS Lite', error: 'Demasiados intentos. Espera 15 minutos.', next });
  }
  const password = String(req.body?.password || '');
  if (!config.adminPassword || !safeEqual(password, config.adminPassword)) {
    registerFailure(req.ip);
    return res.status(401).render('login', { title: 'Iniciar sesión - BaaS Lite', error: 'Contraseña incorrecta.', next });
  }
  attempts.delete(req.ip);
  res.setHeader('Set-Cookie', `${COOKIE}=${createSessionToken()}; ${cookieOptions(config.sessionHours * 3600)}`);
  res.redirect(303, next);
});

authRouter.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieOptions(0)}`);
  res.redirect(303, '/login');
});

// ── Middleware de autenticación ──────────────────────────────────────────────
const PUBLIC_PATHS = new Set(['/login', '/api/health']);
const isApi = (req) => req.path.startsWith('/api/');

/**
 * Deja pasar las rutas públicas; con sesión válida marca req.admin; con API key válida marca req.tenant
 * (solo para /api/data). Sin credenciales: 401 en la API y redirección a /login en las páginas.
 */
export async function authenticate(req, res, next) {
  if (PUBLIC_PATHS.has(req.path)) return next();

  if (isValidSession(parseCookies(req.headers.cookie)[COOKIE])) {
    req.admin = true;
    return next();
  }

  const apiKey = req.get('x-api-key');
  if (apiKey) {
    try {
      const [tenant] = await db.select().from(tenants).where(eq(tenants.apiKeyHash, hashApiKey(apiKey))).limit(1);
      if (!tenant) return res.status(401).json({ success: false, error: 'API key inválida.' });
      if (!req.path.startsWith('/api/data/')) {
        return res.status(403).json({ success: false, error: 'La API key solo da acceso a /api/data de tu organización.' });
      }
      if (tenant.status !== 'active') {
        return res.status(403).json({ success: false, error: 'La organización está suspendida.' });
      }
      // Consumo medido: cada petición con API key suma una llamada al tenant
      await db.update(tenants).set({ apiCalls: sql`${tenants.apiCalls} + 1` }).where(eq(tenants.id, tenant.id));
      req.tenant = tenant;
      return next();
    } catch (error) {
      return next(error);
    }
  }

  if (isApi(req)) {
    return res.status(401).json({ success: false, error: 'No autenticado: inicia sesión o envía el encabezado x-api-key.' });
  }
  res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}
