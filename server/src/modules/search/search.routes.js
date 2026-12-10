import { Router } from 'express';
import { requireAuth } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { requireWorkspacePermission } from '../workspaces/index.js';
import { searchSchema } from './search.validation.js';
import * as searchController from './search.controller.js';

// /api/v1/workspaces/:workspaceId/search?q=  -> projects, tasks and people of the workspace matching the text
const searchRouter = Router({ mergeParams: true });

searchRouter.use(requireAuth);
searchRouter.get('/', validate(searchSchema), requireWorkspacePermission('workspace:view', 'workspaceId'), searchController.search);

export default searchRouter;
