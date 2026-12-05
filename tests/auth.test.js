import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, TEST_PASSWORD } from './helpers.js';

let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.close(); });

test('sin sesión la API responde 401 y las páginas redirigen a /login', async () => {
  const api = await srv.request('GET', '/api/tenants', null, { auth: false });
  assert.equal(api.status, 401);
  const page = await srv.request('GET', '/', null, { auth: false });
  assert.equal(page.status, 302);
  assert.match(page.headers.get('location'), /^\/login\?next=/);
});

test('/api/health y /login son públicos', async () => {
  assert.equal((await srv.request('GET', '/api/health', null, { auth: false })).status, 200);
  const login = await srv.request('GET', '/login', null, { auth: false });
  assert.equal(login.status, 200);
  assert.match(login.text, /name="password"/);
});

test('una contraseña incorrecta responde 401 y no entrega cookie', async () => {
  const res = await srv.login('incorrecta');
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('la cookie de sesión es HttpOnly y una cookie alterada se rechaza', async () => {
  const res = await srv.login(TEST_PASSWORD);
  assert.equal(res.status, 303);
  assert.match(res.headers.get('set-cookie'), /HttpOnly/);
  const forged = srv.cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  const api = await srv.request('GET', '/api/tenants', null, { auth: false, headers: { Cookie: forged } });
  assert.equal(api.status, 401);
});

test('la API key de un tenant solo accede a /api/data de su organización', async () => {
  const a = await srv.request('POST', '/api/tenants', { name: 'Org A', subdomain: 'org-a' });
  const b = await srv.request('POST', '/api/tenants', { name: 'Org B', subdomain: 'org-b' });
  assert.match(a.json.apiKey, /^bl_/);
  assert.equal(a.json.data.apiKeyHash, undefined); // el hash nunca se expone
  const keyA = { headers: { 'x-api-key': a.json.apiKey }, auth: false };

  // Crea una colección con la clave de A: queda en la organización A aunque pida otra
  const colA = await srv.request('POST', '/api/data/collections', { name: 'pedidos', tenantId: b.json.data.id }, keyA);
  assert.equal(colA.status, 201);
  assert.equal(colA.json.data.tenantId, a.json.data.id);

  // Solo ve sus colecciones
  const list = await srv.request('GET', '/api/data/collections', null, keyA);
  assert.ok(list.json.data.every((c) => c.tenantId === a.json.data.id));

  // No puede leer una colección de otra organización
  const colB = await srv.request('POST', '/api/data/collections', { name: 'clientes', tenantId: b.json.data.id });
  const forbidden = await srv.request('GET', `/api/data/collections/${colB.json.data.id}/records`, null, keyA);
  assert.equal(forbidden.status, 403);

  // Ni usar la API de administración
  assert.equal((await srv.request('GET', '/api/tenants', null, keyA)).status, 403);
});

test('una API key inválida responde 401 y regenerar la clave invalida la anterior', async () => {
  const bad = await srv.request('GET', '/api/data/collections', null, { auth: false, headers: { 'x-api-key': 'bl_falsa' } });
  assert.equal(bad.status, 401);

  const t = await srv.request('POST', '/api/tenants', { name: 'Org C', subdomain: 'org-c' });
  const nueva = await srv.request('POST', `/api/tenants/${t.json.data.id}/api-key`);
  assert.equal(nueva.status, 200);
  const vieja = await srv.request('GET', '/api/data/collections', null, { auth: false, headers: { 'x-api-key': t.json.apiKey } });
  assert.equal(vieja.status, 401);
  const ok = await srv.request('GET', '/api/data/collections', null, { auth: false, headers: { 'x-api-key': nueva.json.apiKey } });
  assert.equal(ok.status, 200);
});

test('las rutas inexistentes responden 404 (JSON en la API, página propia en el panel)', async () => {
  const api = await srv.request('GET', '/api/no-existe');
  assert.equal(api.status, 404);
  assert.equal(api.json.success, false);
  const page = await srv.request('GET', '/no-existe');
  assert.equal(page.status, 404);
  assert.match(page.text, /no existe/);
});
