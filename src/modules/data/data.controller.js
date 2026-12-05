import { handle } from '../../errors.js';
import {
  listCollections, createCollection, deleteCollection, listRecords, insertRecord, deleteRecord
} from './data.service.js';

/**
 * Datos dinámicos (colecciones y registros JSON).
 * - Superadmin (sesión): gestiona las colecciones de todas las organizaciones.
 * - Tenant (x-api-key): req.tenant está definido y solo accede a lo de su organización.
 */
export const dataController = {
  // Las del tenant de la API key, o filtradas por ?tenantId= para el superadmin
  listCollections: handle(async (req, res) => {
    res.json({ success: true, data: await listCollections(req.tenant?.id || req.query.tenantId) });
  }),

  // Con API key, la colección siempre se crea en la organización de la clave
  createCollection: handle(async (req, res) => {
    const body = { ...req.body, tenantId: req.tenant?.id || req.body?.tenantId };
    res.status(201).json({ success: true, data: await createCollection(body) });
  }),

  deleteCollection: handle(async (req, res) => {
    const col = await deleteCollection(req.params.collectionId, req.tenant?.id);
    res.json({ success: true, message: `Colección ${col.id} eliminada correctamente.` });
  }),

  listRecords: handle(async (req, res) => {
    res.json({ success: true, data: await listRecords(req.params.collectionId, req.tenant?.id) });
  }),

  insertRecord: handle(async (req, res) => {
    const rec = await insertRecord(req.params.collectionId, req.body?.data, req.tenant?.id);
    res.status(201).json({ success: true, data: rec });
  }),

  deleteRecord: handle(async (req, res) => {
    const rec = await deleteRecord(req.params.collectionId, req.params.recordId, req.tenant?.id);
    res.json({ success: true, message: `Registro ${rec.id} eliminado correctamente.` });
  })
};
