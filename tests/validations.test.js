import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

// Reglas de negocio del issue #53: los datos inválidos responden 400/403/404/409 en lugar de 201/200.
let srv;
let config; // se importa después de startTestServer: config.js lee las variables al cargarse
before(async () => {
  srv = await startTestServer();
  ({ config } = await import('../src/config.js'));
});
after(async () => { await srv.close(); });

const crearTenant = (body) => srv.request('POST', '/api/tenants', body);

test('tenants: nombre, subdominio y plan son obligatorios y válidos (#29)', async () => {
  assert.equal((await crearTenant({ subdomain: 'sin-nombre' })).status, 400);
  assert.equal((await crearTenant({ name: 'Sin subdominio' })).status, 400);
  assert.equal((await crearTenant({ name: 'Plan raro', subdomain: 'plan-raro', plan: 'gratis' })).status, 400);
  assert.equal((await crearTenant({ name: 'Valido', subdomain: 'valido', plan: 'pro' })).status, 201);
  assert.equal((await crearTenant({ name: 'Repetido', subdomain: 'valido' })).status, 409);
});

test('tenants: se respeta el límite maxTenants (#29)', async () => {
  const original = config.limits.maxTenants;
  const { json } = await srv.request('GET', '/api/tenants');
  config.limits.maxTenants = json.data.length;
  try {
    const res = await crearTenant({ name: 'Uno más', subdomain: 'uno-mas' });
    assert.equal(res.status, 409);
    assert.match(res.json.error, /límite/);
  } finally {
    config.limits.maxTenants = original;
  }
});

test('usuarios: rol, email y organización se validan (#37)', async () => {
  const base = { tenantId: 'tenant-001', name: 'Ana Pérez', email: 'ana@acme.com' };
  assert.equal((await srv.request('POST', '/api/users', { ...base, role: 'superjefe' })).status, 400);
  assert.equal((await srv.request('POST', '/api/users', { ...base, email: 'no-es-email' })).status, 400);
  assert.equal((await srv.request('POST', '/api/users', { ...base, tenantId: 'tenant-no-existe' })).status, 404);
  assert.equal((await srv.request('POST', '/api/users', { ...base, role: 'editor' })).status, 201);
  assert.equal((await srv.request('POST', '/api/users', { ...base, email: 'ANA@acme.com' })).status, 409);
  assert.equal((await srv.request('PATCH', '/api/users/usr-001/role', { role: 'root' })).status, 400);
});

test('datos: colección y contenido deben existir y ser válidos (#40)', async () => {
  const noExiste = await srv.request('POST', '/api/data/collections/col-no-existe/records', { data: { a: 1 } });
  assert.equal(noExiste.status, 404);
  assert.equal((await srv.request('POST', '/api/data/collections/col-001/records', { data: [1, 2] })).status, 400);
  assert.equal((await srv.request('POST', '/api/data/collections/col-001/records', { data: {} })).status, 400);
  assert.equal((await srv.request('POST', '/api/data/collections', { tenantId: 'tenant-no-existe', name: 'x1' })).status, 404);
  assert.equal((await srv.request('POST', '/api/data/collections', { tenantId: 'tenant-001', name: 'con espacios' })).status, 400);
  assert.equal((await srv.request('POST', '/api/data/collections', { tenantId: 'tenant-001', name: 'products' })).status, 409);
});

test('datos: se puede borrar un registro y se respeta maxRecordsPerTenant', async () => {
  const rec = await srv.request('POST', '/api/data/collections/col-001/records', { data: { sku: 'TMP' } });
  assert.equal(rec.status, 201);
  const url = `/api/data/collections/col-001/records/${rec.json.data.id}`;
  assert.equal((await srv.request('DELETE', url)).status, 200);
  assert.equal((await srv.request('DELETE', url)).status, 404);

  const original = config.limits.maxRecordsPerTenant;
  config.limits.maxRecordsPerTenant = 3; // tenant-001 ya tiene 3 registros semilla
  try {
    assert.equal((await srv.request('POST', '/api/data/collections/col-001/records', { data: { sku: 'X' } })).status, 409);
  } finally {
    config.limits.maxRecordsPerTenant = original;
  }
});

test('suspender un tenant bloquea sus escrituras y su API key (#53)', async () => {
  const t = await crearTenant({ name: 'Suspendida SAC', subdomain: 'suspendida' });
  const id = t.json.data.id;
  const key = { auth: false, headers: { 'x-api-key': t.json.apiKey } };
  const col = await srv.request('POST', '/api/data/collections', { tenantId: id, name: 'ventas' });
  assert.equal(col.status, 201);

  await srv.request('PATCH', `/api/tenants/${id}/status`);
  assert.equal((await srv.request('POST', '/api/users', { tenantId: id, name: 'Luis', email: 'luis@s.com' })).status, 403);
  assert.equal((await srv.request('POST', '/api/data/collections', { tenantId: id, name: 'otra' })).status, 403);
  assert.equal((await srv.request('POST', `/api/data/collections/${col.json.data.id}/records`, { data: { a: 1 } })).status, 403);
  assert.equal((await srv.request('GET', '/api/data/collections', null, key)).status, 403);

  await srv.request('PATCH', `/api/tenants/${id}/status`); // reactivar
  assert.equal((await srv.request('GET', '/api/data/collections', null, key)).status, 200);
});

test('un JSON mal formado responde 400 con un mensaje claro', async () => {
  const res = await fetch(srv.baseUrl + '/api/tenants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: srv.cookie },
    body: '{"name": '
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /JSON válido/);
});
