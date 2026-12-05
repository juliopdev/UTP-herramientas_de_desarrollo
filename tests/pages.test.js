import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

// Páginas SSR del panel (#54): cada página responde 200 con sesión y redirige a /login sin ella.
let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.close(); });

test('las páginas exigen sesión y redirigen a /login', async () => {
  for (const url of ['/tenants', '/tenants/tenant-001', '/collections/col-001']) {
    const res = await srv.request('GET', url, null, { auth: false });
    assert.equal(res.status, 302, url);
    assert.match(res.headers.get('location'), /^\/login\?next=/);
  }
});

test('/tenants lista las organizaciones con su formulario de alta', async () => {
  const { status, text } = await srv.request('GET', '/tenants');
  assert.equal(status, 200);
  assert.match(text, /Registrar organización/);
  assert.match(text, /Acme Corporation/);
  assert.match(text, /href="\/tenants\/tenant-001"/);
});

test('/tenants/:id muestra consumo, colecciones, usuarios y reportes de la organización', async () => {
  const { status, text } = await srv.request('GET', '/tenants/tenant-001');
  assert.equal(status, 200);
  for (const texto of ['Acme Corporation', 'Colecciones de datos', 'Usuarios y roles', 'Reportes de consumo', 'x-api-key']) {
    assert.match(text, new RegExp(texto));
  }
  assert.match(text, /href="\/collections\/col-001"/);
});

test('/collections/:id muestra los registros y el formulario JSON', async () => {
  const { status, text } = await srv.request('GET', '/collections/col-001');
  assert.equal(status, 200);
  assert.match(text, /ACM-100/);
  assert.match(text, /data-json/);
});

test('una organización o colección inexistente muestra la página 404', async () => {
  assert.equal((await srv.request('GET', '/tenants/tenant-no-existe')).status, 404);
  assert.equal((await srv.request('GET', '/collections/col-no-existe')).status, 404);
});

test('el navbar enlaza páginas reales y el selector de organización', async () => {
  const { text } = await srv.request('GET', '/');
  assert.match(text, /<option value="\/tenants\/tenant-001"/);
  assert.match(text, /href="\/tenants"/);
  assert.doesNotMatch(text, /href="\/api\/tenants"/); // ya no abre JSON crudo
  assert.doesNotMatch(text, /SQLite|10 Semanas|Integrante/); // textos heredados de avances anteriores
});
