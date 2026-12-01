import { Router } from 'express';
import { requireAuth } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { requireWorkspacePermission } from '../workspaces/index.js';
import { requireChannelAccess, requireMessageAccess } from './messages.middleware.js';
import {
  createChannelSchema,
  editMessageSchema,
  idParams,
  listMessagesSchema,
  openDirectSchema,
  sendMessageSchema,
  updateChannelSchema,
  workspaceParams,
} from './messages.validation.js';
import * as messagesController from './messages.controller.js';

// /api/v1/workspaces/:workspaceId/channels  -> the channels you can see in a workspace, and creating one
export const workspaceChannelsRouter = Router({ mergeParams: true });

workspaceChannelsRouter.use(requireAuth);
workspaceChannelsRouter.get(
  '/',
  validate(workspaceParams),
  requireWorkspacePermission('workspace:view', 'workspaceId'),
  messagesController.listChannels
);
workspaceChannelsRouter.post(
  '/',
  validate(createChannelSchema),
  requireWorkspacePermission('channel:create', 'workspaceId'),
  messagesController.createChannel
);

// /api/v1/workspaces/:workspaceId/direct  -> find or start a direct conversation with another member
export const workspaceDirectRouter = Router({ mergeParams: true });

workspaceDirectRouter.use(requireAuth);
workspaceDirectRouter.post(
  '/',
  validate(openDirectSchema),
  requireWorkspacePermission('workspace:view', 'workspaceId'),
  messagesController.openDirect
);

// /api/v1/channels/:id  -> one channel and its messages; access is checked through the channel
export const channelsRouter = Router();

channelsRouter.use(requireAuth);
channelsRouter.patch('/:id', validate(updateChannelSchema), requireChannelAccess('manage'), messagesController.updateChannel);
channelsRouter.delete('/:id', validate(idParams), requireChannelAccess('manage'), messagesController.deleteChannel);
channelsRouter.get('/:id/messages', validate(listMessagesSchema), requireChannelAccess('view'), messagesController.listMessages);
channelsRouter.post('/:id/messages', validate(sendMessageSchema), requireChannelAccess('view'), messagesController.sendMessage);
channelsRouter.post('/:id/read', validate(idParams), requireChannelAccess('view'), messagesController.markRead);

// /api/v1/messages/:id  -> editing and deleting one message
export const messagesRouter = Router();

messagesRouter.use(requireAuth);
messagesRouter.patch('/:id', validate(editMessageSchema), requireMessageAccess('edit'), messagesController.editMessage);
messagesRouter.delete('/:id', validate(idParams), requireMessageAccess('delete'), messagesController.deleteMessage);
