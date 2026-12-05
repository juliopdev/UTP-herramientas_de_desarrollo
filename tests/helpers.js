import { once } from 'node:events';

export const TEST_PASSWORD = 'clave-de-prueba';

// Levanta la app en un puerto libre con una base PGlite en memoria propia de este archivo de pruebas
// e inicia sesión como superadmin: request() envía la cookie de sesión salvo que se pida lo contrario.
export async function startTestServer() {
  delete process.env.DATABASE_URL; // las pruebas nunca tocan la base de la nube
  process.env.PGLITE_DIR = 'memory://'; // config.js lee las variables al importarse: va antes del import
  process.env.ADMIN_PASSWORD = TEST_PASSWORD;
  process.env.SESSION_SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres';
  const { app } = await import('../src/app.js');
  const { initDatabase, closeDatabase } = await import('../src/db/index.js');
  await initDatabase();
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const close = async () => {
    server.close();
    await closeDatabase();
  };

  // Envía el formulario de /login y devuelve la respuesta sin seguir la redirección
  const login = (password) => fetch(baseUrl + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password }),
    redirect: 'manual'
  });

  const loginRes = await login(TEST_PASSWORD);
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  /**
   * Atajo para pedir JSON a la API.
   * opts.auth = false → sin cookie de sesión; opts.headers → encabezados extra (p. ej. x-api-key).
   */
  const request = async (method, url, body, opts = {}) => {
    const headers = { ...(opts.headers || {}) };
    if (body) headers['Content-Type'] = 'application/json';
    if (opts.auth !== false) headers.Cookie = cookie;
    const res = await fetch(baseUrl + url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual'
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* respuesta HTML */ }
    return { status: res.status, json, text, headers: res.headers };
  };

  return { baseUrl, close, request, login, cookie };
}
