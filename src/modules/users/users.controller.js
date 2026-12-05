import { handle } from '../../errors.js';
import { listUsers, createUser, updateUserRole } from './users.service.js';

// Controladores de la API: las reglas viven en users.service.js
export const usersController = {
  list: handle(async (req, res) => {
    res.json({ success: true, data: await listUsers(req.query.tenantId) });
  }),

  create: handle(async (req, res) => {
    res.status(201).json({ success: true, data: await createUser(req.body) });
  }),

  updateRole: handle(async (req, res) => {
    const user = await updateUserRole(req.params.id, req.body?.role);
    res.json({ success: true, data: user, message: `Rol actualizado a ${user.role}` });
  })
};
