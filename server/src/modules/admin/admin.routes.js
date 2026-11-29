import { Router } from 'express';
import { requireAuth } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { requirePlatformAdmin } from './admin.middleware.js';
import { changePlanSchema, idParams, listUsersSchema, listWorkspacesSchema } from './admin.validation.js';
import * as adminController from './admin.controller.js';

// /api/v1/admin  -> the platform admin area (owners of TeamSync only)
const adminRouter = Router();

adminRouter.use(requireAuth, requirePlatformAdmin);

adminRouter.get('/stats', adminController.stats);

adminRouter.get('/users', validate(listUsersSchema), adminController.listUsers);
adminRouter.post('/users/:id/suspend', validate(idParams), adminController.suspendUser);
adminRouter.post('/users/:id/reactivate', validate(idParams), adminController.reactivateUser);
adminRouter.delete('/users/:id', validate(idParams), adminController.deleteUser);

adminRouter.get('/workspaces', validate(listWorkspacesSchema), adminController.listWorkspaces);
adminRouter.patch('/workspaces/:id/plan', validate(changePlanSchema), adminController.changePlan);

export default adminRouter;
