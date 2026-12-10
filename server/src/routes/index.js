import { Router } from 'express';
import { adminRouter } from '../modules/admin/index.js';
import { authRoutes } from '../modules/auth/index.js';
import { usersRoutes } from '../modules/users/index.js';
import { projectsRouter, workspaceProjectsRouter } from '../modules/projects/index.js';
import { projectTasksRouter, tasksRouter, workspaceTaskCountsRouter } from '../modules/tasks/index.js';
import { commentsRouter, taskCommentsRouter } from '../modules/comments/index.js';
import { dashboardRouter } from '../modules/dashboard/index.js';
import { searchRouter } from '../modules/search/index.js';
import { notificationsRouter } from '../modules/notifications/index.js';
import { channelsRouter, messagesRouter, workspaceChannelsRouter, workspaceDirectRouter } from '../modules/messages/index.js';
import { workspacesRoutes } from '../modules/workspaces/index.js';

// Mounted at /api/v1 by app.js.
const router = Router();

router.use('/auth', authRoutes);
router.use('/admin', adminRouter);
router.use('/users', usersRoutes);
router.use('/workspaces/:workspaceId/projects', workspaceProjectsRouter);
router.use('/workspaces/:workspaceId/task-counts', workspaceTaskCountsRouter);
router.use('/workspaces/:workspaceId/dashboard', dashboardRouter);
router.use('/workspaces/:workspaceId/search', searchRouter);
router.use('/workspaces/:workspaceId/channels', workspaceChannelsRouter);
router.use('/workspaces/:workspaceId/direct', workspaceDirectRouter);
router.use('/workspaces', workspacesRoutes);
router.use('/projects/:id/tasks', projectTasksRouter);
router.use('/projects', projectsRouter);
router.use('/tasks/:id/comments', taskCommentsRouter);
router.use('/tasks', tasksRouter);
router.use('/comments', commentsRouter);
router.use('/notifications', notificationsRouter);
router.use('/channels', channelsRouter);
router.use('/messages', messagesRouter);

export default router;
