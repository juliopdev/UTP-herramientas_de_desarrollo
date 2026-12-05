import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.close(); });

test('POST /api/reports/generate mide el consumo real en lugar de aceptar valores escritos a mano', async () => {
  // Una llamada con la API key del tenant cuenta como consumo
  const nueva = await srv.request('POST', '/api/tenants/tenant-001/api-key');
  await srv.request('GET', '/api/data/collections', null, { auth: false, headers: { 'x-api-key': nueva.json.apiKey } });

  const { status, json } = await srv.request('POST', '/api/reports/generate', { tenantId: 'tenant-001', storageMb: 999, apiCalls: 999 });
  assert.equal(status, 201);
  assert.notEqual(json.data.storageMb, 999);
  assert.ok(json.data.storageMb > 0, 'los registros semilla de tenant-001 ocupan espacio');
  assert.equal(json.data.apiCalls, 1);
});

test('el resumen y la exportación de un tenant inexistente responden 404 (#30)', async () => {
  assert.equal((await srv.request('GET', '/api/reports/summary/tenant-no-existe')).status, 404);
  assert.equal((await srv.request('GET', '/api/reports/export/tenant-no-existe')).status, 404);
  assert.equal((await srv.request('POST', '/api/reports/generate', { tenantId: 'tenant-no-existe' })).status, 404);
});

test('el resumen de consumo incluye el uso actual medido', async () => {
  const { status, json } = await srv.request('GET', '/api/reports/summary/tenant-001');
  assert.equal(status, 200);
  assert.equal(json.current.records, 3);
  assert.ok(json.summary.totalReports >= 1);
});

test('el panel muestra el formulario de reportes', async () => {
  const { text } = await srv.request('GET', '/');
  assert.match(text, /data-api="\/api\/reports\/generate"/);
});
