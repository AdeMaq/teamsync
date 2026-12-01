import asyncHandler from '../../core/utils/asyncHandler.js';
import { sendSuccess } from '../../core/utils/apiResponse.js';
import { HTTP } from '../../core/constants/httpStatusCodes.js';
import * as messagesService from './messages.service.js';

// What the service needs to know about the caller. req.membership comes from the access middleware.
const contextOf = (req) => ({ userId: req.user.id, role: req.membership.role, joinedAt: req.membership.joinedAt });

// ---- /workspaces/:workspaceId/channels and /direct (req.workspace from requireWorkspacePermission) ----

export const listChannels = asyncHandler(async (req, res) => {
  sendSuccess(res, { channels: await messagesService.listChannels(req.workspace.id, contextOf(req)) });
});

export const createChannel = asyncHandler(async (req, res) => {
  const channel = await messagesService.createChannel(req.workspace.id, contextOf(req), req.body);
  sendSuccess(res, { channel }, HTTP.CREATED);
});

export const openDirect = asyncHandler(async (req, res) => {
  sendSuccess(res, { channel: await messagesService.openDirect(req.workspace.id, contextOf(req), req.body) });
});

// ---- /channels/:id (req.channel from requireChannelAccess) ----

export const updateChannel = asyncHandler(async (req, res) => {
  sendSuccess(res, { channel: await messagesService.updateChannel(req.channel, contextOf(req), req.body) });
});

export const deleteChannel = asyncHandler(async (req, res) => {
  await messagesService.deleteChannel(req.channel);
  sendSuccess(res, null);
});

export const listMessages = asyncHandler(async (req, res) => {
  sendSuccess(res, await messagesService.listMessages(req.channel, contextOf(req), req.valid.query));
});

export const sendMessage = asyncHandler(async (req, res) => {
  const message = await messagesService.sendMessage(req.channel, contextOf(req), req.body);
  sendSuccess(res, { message }, HTTP.CREATED);
});

export const markRead = asyncHandler(async (req, res) => {
  await messagesService.markChannelRead(req.channel, contextOf(req));
  sendSuccess(res, null);
});

// ---- /messages/:id (req.message and req.channel from requireMessageAccess) ----

export const editMessage = asyncHandler(async (req, res) => {
  sendSuccess(res, { message: await messagesService.editMessage(req.message, req.channel, contextOf(req), req.body) });
});

export const deleteMessage = asyncHandler(async (req, res) => {
  await messagesService.deleteMessage(req.message, req.channel);
  sendSuccess(res, null);
});
