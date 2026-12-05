import { once } from 'node:events';

// Levanta la app en un puerto libre con una base PGlite en memoria propia de este archivo de pruebas.
export async function startTestServer() {
  delete process.env.DATABASE_URL; // las pruebas nunca tocan la base de la nube
  process.env.PGLITE_DIR = 'memory://'; // config.js lee las variables al importarse: va antes del import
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

  // Atajo para pedir JSON a la API
  const request = async (method, url, body) => {
    const res = await fetch(baseUrl + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* respuesta HTML */ }
    return { status: res.status, json, text };
  };

  return { baseUrl, close, request };
}
