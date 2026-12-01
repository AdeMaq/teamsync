import ApiError from '../../core/errors/ApiError.js';
import { ERROR_CODES } from '../../core/errors/errorTypes.js';
import { HTTP } from '../../core/constants/httpStatusCodes.js';
import { getMembership } from '../workspaces/index.js';
import * as messagesService from './messages.service.js';

const forbidden = (message) => new ApiError(HTTP.FORBIDDEN, ERROR_CODES.FORBIDDEN, message);

// Can this person see the channel? Workspace members see public channels; only its two people see a direct one.
// Anyone else gets the same 404 as a channel that does not exist.
const loadAccess = async (channelId, userId) => {
  const channel = await messagesService.findChannel(channelId);
  const access = channel && messagesService.isChannelMember(channel, userId) && (await getMembership(channel.workspace, userId));
  if (!access) throw new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Channel not found');
  return { channel, membership: access.membership };
};

// Routes naming a channel (/channels/:id...). `action`: 'view' (read, post, mark read) or 'manage' (rename, delete).
// Sets req.channel and req.membership. Run requireAuth and validate() on the params first.
export const requireChannelAccess = (action) => async (req, _res, next) => {
  try {
    const { channel, membership } = await loadAccess(req.params.id, req.user.id);

    if (action === 'manage' && !messagesService.canManageChannel(channel, membership.role, req.user.id)) {
      throw forbidden(
        channel.isDefault
          ? '#general cannot be renamed or deleted'
          : channel.type === 'direct'
            ? 'Direct conversations cannot be renamed or deleted'
            : 'Only the channel creator or a workspace admin can do this'
      );
    }

    req.channel = channel;
    req.membership = membership;
    next();
  } catch (err) {
    next(err);
  }
};

// Routes naming a message (/messages/:id). `action`: 'edit' (author only) or 'delete' (author, or an admin).
// Sets req.message, req.channel and req.membership.
export const requireMessageAccess = (action) => async (req, _res, next) => {
  try {
    const message = await messagesService.findMessage(req.params.id);
    if (!message) throw new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Message not found');

    let access;
    try {
      access = await loadAccess(message.channel, req.user.id);
    } catch {
      throw new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Message not found'); // same answer for outsiders
    }

    if (message.deletedAt) throw new ApiError(HTTP.CONFLICT, ERROR_CODES.CONFLICT, 'This message was deleted');

    const allowed =
      action === 'edit'
        ? messagesService.canEditMessage(message, req.user.id)
        : messagesService.canDeleteMessage(message, access.membership.role, req.user.id);
    if (!allowed) {
      throw forbidden(action === 'edit' ? 'Only the author can edit a message' : 'Only the author or a workspace admin can delete a message');
    }

    req.message = message;
    req.channel = access.channel;
    req.membership = access.membership;
    next();
  } catch (err) {
    next(err);
  }
};
