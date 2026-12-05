import { db, newId } from '../../db/index.js';
import { collections, records } from '../../db/schema.js';
import { eq } from 'drizzle-orm';

/**
 * Datos dinámicos (colecciones y registros JSON).
 * - Superadmin (sesión): ve y gestiona las colecciones de todas las organizaciones.
 * - Tenant (x-api-key): req.tenant está definido y solo accede a lo de su organización.
 */

// Busca la colección de la URL y comprueba que pertenezca al tenant de la API key (si la hay).
async function findCollection(req, res) {
  const [col] = await db.select().from(collections).where(eq(collections.id, req.params.collectionId)).limit(1);
  if (!col) {
    res.status(404).json({ success: false, error: 'Colección no encontrada.' });
    return null;
  }
  if (req.tenant && col.tenantId !== req.tenant.id) {
    res.status(403).json({ success: false, error: 'La colección pertenece a otra organización.' });
    return null;
  }
  return col;
}

export const dataController = {
  // Listar colecciones: las del tenant de la API key, o filtradas por ?tenantId= para el superadmin
  async listCollections(req, res, next) {
    try {
      const tenantId = req.tenant?.id || req.query.tenantId;
      const query = db.select().from(collections);
      const allCols = tenantId ? await query.where(eq(collections.tenantId, tenantId)) : await query;
      res.json({ success: true, data: allCols });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Crear colección dinámica (con API key, siempre en la organización de la clave)
  async createCollection(req, res, next) {
    try {
      const { tenantId, name, schema } = req.body;
      const newCol = {
        id: newId('col'),
        tenantId: req.tenant?.id || tenantId || 'tenant-001',
        name: name || 'items',
        schemaJson: schema || {},
        createdAt: new Date()
      };
      await db.insert(collections).values(newCol);
      res.status(201).json({ success: true, data: newCol });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Insertar registro dinámico: el tenant del registro es siempre el dueño de la colección
  async insertRecord(req, res, next) {
    try {
      const col = await findCollection(req, res);
      if (!col) return;
      const newRec = {
        id: newId('rec'),
        collectionId: col.id,
        tenantId: col.tenantId,
        dataJson: req.body.data || {},
        createdAt: new Date()
      };
      await db.insert(records).values(newRec);
      res.status(201).json({ success: true, data: newRec });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Listar registros de una colección
  async listRecords(req, res, next) {
    try {
      const col = await findCollection(req, res);
      if (!col) return;
      const all = await db.select().from(records).where(eq(records.collectionId, col.id));
      res.json({ success: true, data: all });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },

  // Eliminar colección por ID (sus registros se borran en cascada)
  async deleteCollection(req, res, next) {
    try {
      const col = await findCollection(req, res);
      if (!col) return;
      await db.delete(collections).where(eq(collections.id, col.id));
      res.json({ success: true, message: `Colección ${col.id} eliminada correctamente.` });
    } catch (error) {
      next(error); // lo responde el manejador central de errores
    }
  },
};
