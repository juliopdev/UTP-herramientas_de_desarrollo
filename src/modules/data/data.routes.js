import { Router } from 'express';
import { dataController } from './data.controller.js';

export const dataRouter = Router();

// Endpoints del módulo de Datos Dinámicos (colecciones y registros JSON)
dataRouter.get('/collections', dataController.listCollections);
dataRouter.post('/collections', dataController.createCollection);
dataRouter.delete('/collections/:collectionId', dataController.deleteCollection);
dataRouter.get('/collections/:collectionId/records', dataController.listRecords);
dataRouter.post('/collections/:collectionId/records', dataController.insertRecord);
dataRouter.delete('/collections/:collectionId/records/:recordId', dataController.deleteRecord);
