import ApiError from '../../core/errors/ApiError.js';
import { ERROR_CODES } from '../../core/errors/errorTypes.js';
import { HTTP } from '../../core/constants/httpStatusCodes.js';
import { can } from '../../core/constants/permissions.js';
import { eventBus } from '../../events/eventBus.js';
import { EVENTS } from '../../events/eventNames.js';
import { getMemberProfiles, getMembership } from '../workspaces/index.js';
import * as messagesRepository from './messages.repository.js';

// Chat: channels (public, or a direct conversation between two members) and their messages.
// Every change is announced on the event bus with the list of people who can see it (`recipients`), and the
// socket gateway delivers it to their open tabs. Callers pass `ctx` = { userId, role, joinedAt }.

export const MAX_PUBLIC_CHANNELS = 100;
export const PAGE_DEFAULT = 50;
const EXCERPT_LENGTH = 140;

const idOf = (value) => String(value?._id ?? value);

const notFound = (what) => new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, `${what} not found`);
const fieldError = (status, code, field, message) => new ApiError(status, code, message, [{ field, message }]);
const duplicateName = () =>
  fieldError(HTTP.CONFLICT, ERROR_CODES.CONFLICT, 'name', 'A channel with this name already exists');
const isDuplicateKey = (err) => err?.code === 11000;

// ---- Who may do what ----

export const isChannelMember = (channel, userId) =>
  channel.type === 'public' || channel.members.some((m) => idOf(m) === idOf(userId));

// Renaming or deleting: public channels only, never "#general"; their creator or a workspace admin/owner.
export const canManageChannel = (channel, role, userId) =>
  channel.type === 'public' &&
  !channel.isDefault &&
  (idOf(channel.createdBy) === idOf(userId) || can(role, 'channel:manage'));

export const canEditMessage = (message, userId) => !message.deletedAt && senderIdOf(message) === idOf(userId);

export const canDeleteMessage = (message, role, userId) =>
  !message.deletedAt && (senderIdOf(message) === idOf(userId) || can(role, 'message:delete'));

// Everyone who can see the channel: its two members, or every member of the workspace.
const audienceOf = async (channel) =>
  channel.type === 'direct'
    ? channel.members.map(idOf)
    : Object.keys(await getMemberProfiles(channel.workspace));

// ---- Shapes ----

const person = (p) => (p?._id ? { _id: idOf(p._id), name: p.name, avatar: p.avatar ?? '' } : null);

// `viewer` (ctx) adds what only that person sees: unread count, canManage, the other side of a direct message.
const toChannel = (channel, viewer = null, unreadCount = 0) => {
  const members = channel.type === 'direct' ? channel.members.map((m) => person(m) ?? { _id: idOf(m) }) : [];
  return {
    _id: idOf(channel._id),
    workspace: idOf(channel.workspace),
    type: channel.type,
    name: channel.name,
    description: channel.description,
    isDefault: channel.isDefault,
    members,
    createdBy: channel.createdBy ? idOf(channel.createdBy) : null,
    lastMessageAt: channel.lastMessageAt ?? null,
    createdAt: channel.createdAt,
    ...(viewer && {
      unreadCount,
      canManage: canManageChannel(channel, viewer.role, viewer.userId),
      // Direct messages: the other person (null if their account is gone).
      otherMember: channel.type === 'direct' ? (members.find((m) => m._id !== idOf(viewer.userId)) ?? null) : null,
    }),
  };
};

// The sender's id even when their account is gone (populating replaces a missing person with null, but
// Mongoose keeps the original id aside).
const senderIdOf = (message) => idOf(message.populated?.('sender') ?? message.sender);

// `sender` is null when that account no longer exists. Deleted messages keep their place, without content.
// `viewer` adds canEdit / canDelete (pushes over the socket go to many people, so they leave it out).
const toMessage = (message, viewer = null) => ({
  _id: idOf(message._id),
  workspace: idOf(message.workspace),
  channel: idOf(message.channel),
  content: message.deletedAt ? '' : message.content,
  mentions: message.deletedAt ? [] : (message.mentions ?? []).map(idOf),
  sender: person(message.sender),
  senderId: senderIdOf(message), // stays set when the account is gone
  editedAt: message.editedAt ?? null,
  deleted: Boolean(message.deletedAt),
  createdAt: message.createdAt,
  ...(viewer && {
    canEdit: canEditMessage(message, viewer.userId),
    canDelete: canDeleteMessage(message, viewer.role, viewer.userId),
  }),
});

const channelLabel = (channel) => (channel.type === 'direct' ? 'Direct message' : `#${channel.name}`);
const excerptOf = (text) => (text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1)}…` : text);

// ---- API used by the access middleware and the socket gateway (through messages/index.js) ----

export const findChannel = (id) => messagesRepository.findChannelById(id);
export const findMessage = (id) => messagesRepository.findMessageById(id);

// For a "typing…" signal: who else should see it, or null when `userId` cannot see the channel.
export const typingAudience = async (userId, channelId) => {
  const channel = await messagesRepository.findChannelById(channelId);
  if (!channel || !isChannelMember(channel, userId)) return null;
  const access = await getMembership(channel.workspace, userId);
  if (!access) return null;
  const profiles = await getMemberProfiles(channel.workspace);
  const recipients = (await audienceOf(channel)).filter((id) => id !== idOf(userId));
  return { workspaceId: idOf(channel.workspace), channelId: idOf(channel._id), user: profiles[idOf(userId)], recipients };
};

// ---- Channels ----

export const listChannels = async (workspaceId, ctx) => {
  await messagesRepository.ensureDefaultChannel(workspaceId);
  const channels = await messagesRepository.listChannelsFor(workspaceId, ctx.userId);
  const reads = await messagesRepository.readMarkersFor(ctx.userId, channels.map((c) => c._id));

  // Never opened: count from when the person joined the workspace, not the channel's whole history.
  const fallback = ctx.joinedAt ?? new Date(0);
  const unread = await Promise.all(
    channels.map((c) => messagesRepository.countUnread(workspaceId, c._id, ctx.userId, reads[idOf(c._id)] ?? fallback))
  );
  return channels.map((c, i) => toChannel(c, ctx, unread[i]));
};

export const createChannel = async (workspaceId, ctx, { name, description = '' }) => {
  await messagesRepository.ensureDefaultChannel(workspaceId);
  if ((await messagesRepository.countChannels(workspaceId)) >= MAX_PUBLIC_CHANNELS) {
    throw new ApiError(HTTP.CONFLICT, ERROR_CODES.CONFLICT, `A workspace can have up to ${MAX_PUBLIC_CHANNELS} channels`);
  }

  let channel;
  try {
    channel = await messagesRepository.createChannel({ workspace: workspaceId, type: 'public', name, description, createdBy: ctx.userId });
  } catch (err) {
    if (isDuplicateKey(err)) throw duplicateName();
    throw err;
  }

  await eventBus.emit(EVENTS.CHANNEL_CREATED, { recipients: await audienceOf(channel), channel: toChannel(channel) });
  return toChannel(channel, ctx);
};

export const updateChannel = async (channel, ctx, changes) => {
  let updated;
  try {
    updated = await messagesRepository.updateChannelById(channel._id, changes);
  } catch (err) {
    if (isDuplicateKey(err)) throw duplicateName();
    throw err;
  }
  if (!updated) throw notFound('Channel');

  await eventBus.emit(EVENTS.CHANNEL_UPDATED, { recipients: await audienceOf(updated), channel: toChannel(updated) });
  return toChannel(updated, ctx);
};

// Removes the channel with all its messages and read markers.
export const deleteChannel = async (channel) => {
  const recipients = await audienceOf(channel);
  await messagesRepository.deleteChannelById(channel._id);
  await eventBus.emit(EVENTS.CHANNEL_DELETED, {
    recipients,
    workspaceId: idOf(channel.workspace),
    channelId: idOf(channel._id),
  });
};

// Finds or starts the direct conversation between the caller and `userId` (another member of the workspace).
export const openDirect = async (workspaceId, ctx, { userId }) => {
  if (idOf(userId) === idOf(ctx.userId)) {
    throw fieldError(HTTP.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'userId', 'You cannot message yourself');
  }
  if (!(await getMembership(workspaceId, userId))) {
    throw fieldError(HTTP.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'userId', 'That person is not a member of this workspace');
  }

  const pair = [idOf(ctx.userId), idOf(userId)].sort();
  const dmKey = pair.join(':');
  let channel = await messagesRepository.findDirectChannel(workspaceId, dmKey);
  let created = false;

  if (!channel) {
    try {
      channel = await messagesRepository.createChannel({ workspace: workspaceId, type: 'direct', members: pair, dmKey, createdBy: ctx.userId });
      created = true;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      channel = await messagesRepository.findDirectChannel(workspaceId, dmKey); // the other person started it at the same moment
    }
  }

  const full = await messagesRepository.findChannelByIdWithMembers(channel._id);
  if (created) await eventBus.emit(EVENTS.CHANNEL_CREATED, { recipients: pair, channel: toChannel(full) });
  return toChannel(full, ctx);
};

// ---- Messages ----

// Oldest first. `before` (a message id in this channel) loads the page of older messages above it.
export const listMessages = async (channel, ctx, { before, limit = PAGE_DEFAULT }) => {
  let cursor = null;
  if (before) {
    const anchor = await messagesRepository.findMessageById(before);
    if (!anchor || idOf(anchor.channel) !== idOf(channel._id)) {
      throw fieldError(HTTP.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'before', 'Unknown message');
    }
    cursor = { createdAt: anchor.createdAt, _id: anchor._id };
  }

  const rows = await messagesRepository.listMessages(channel.workspace, channel._id, { before: cursor, limit: limit + 1 });
  const hasMore = rows.length > limit;
  const messages = rows.slice(0, limit).reverse().map((m) => toMessage(m, ctx));
  return { messages, hasMore };
};

// Mentions must be members; in a direct conversation only its two people can be told.
const checkedMentions = async (channel, mentions = []) => {
  if (!mentions.length) return [];
  const members = await getMemberProfiles(channel.workspace);
  if (mentions.some((id) => !members[idOf(id)])) {
    throw fieldError(HTTP.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'mentions', 'Only members of this workspace can be mentioned');
  }
  return mentions.map(idOf);
};

const notifyAbout = async (channel, message, mentionIds, { includeDirect }) => {
  const audience = new Set(await audienceOf(channel));
  const visibleMentions = mentionIds.filter((id) => audience.has(id));
  const directRecipientIds = includeDirect && channel.type === 'direct' ? [...audience] : [];
  if (!visibleMentions.length && !directRecipientIds.length) return;

  await eventBus.emit(EVENTS.CHAT_NOTIFY, {
    workspaceId: idOf(channel.workspace),
    channelId: idOf(channel._id),
    channelLabel: channelLabel(channel),
    messageId: idOf(message._id),
    authorId: senderIdOf(message),
    excerpt: excerptOf(message.content),
    mentionIds: visibleMentions,
    directRecipientIds,
  });
};

export const sendMessage = async (channel, ctx, { content, mentions = [] }) => {
  const mentionIds = await checkedMentions(channel, mentions);
  const created = await messagesRepository.createMessage({
    workspace: channel.workspace,
    channel: channel._id,
    sender: ctx.userId,
    content,
    mentions: mentionIds,
  });

  await Promise.all([
    messagesRepository.touchChannel(channel._id, created.createdAt),
    messagesRepository.markRead(channel.workspace, channel._id, ctx.userId, created.createdAt), // your own message is read
  ]);

  const message = await messagesRepository.findMessageByIdWithSender(created._id);
  // Notifications first: someone with the channel open marks it read as soon as the push arrives, and that
  // has to find their notification to clear it.
  await notifyAbout(channel, message, mentionIds, { includeDirect: true });
  await eventBus.emit(EVENTS.MESSAGE_CREATED, { recipients: await audienceOf(channel), message: toMessage(message) });
  return toMessage(message, ctx);
};

// Leaving `mentions` out keeps them. Only people newly mentioned are notified.
export const editMessage = async (message, channel, ctx, { content, mentions }) => {
  const mentionIds = mentions === undefined ? undefined : await checkedMentions(channel, mentions);
  const updated = await messagesRepository.updateMessageById(message._id, {
    content,
    editedAt: new Date(),
    ...(mentionIds && { mentions: mentionIds }),
  });
  if (!updated) throw notFound('Message');

  await eventBus.emit(EVENTS.MESSAGE_UPDATED, { recipients: await audienceOf(channel), message: toMessage(updated) });

  const before = new Set((message.mentions ?? []).map(idOf));
  const added = (mentionIds ?? []).filter((id) => !before.has(id));
  if (added.length) await notifyAbout(channel, updated, added, { includeDirect: false });
  return toMessage(updated, ctx);
};

// Soft delete: the message keeps its place as "deleted", without its content or mentions.
export const deleteMessage = async (message, channel) => {
  const updated = await messagesRepository.updateMessageById(message._id, { content: '', mentions: [], deletedAt: new Date() });
  if (!updated) throw notFound('Message');
  await eventBus.emit(EVENTS.MESSAGE_DELETED, {
    recipients: await audienceOf(channel),
    message: toMessage(updated),
    messageId: idOf(message._id),
  });
};

export const markChannelRead = async (channel, ctx) => {
  await messagesRepository.markRead(channel.workspace, channel._id, ctx.userId);
  await eventBus.emit(EVENTS.CHANNEL_READ, { userId: idOf(ctx.userId), channelId: idOf(channel._id) }); // your other tabs
};

// ---- Clean-up after events from other modules (called by messages.events.js) ----

export const handleWorkspaceDeleted = (workspaceId) => messagesRepository.deleteByWorkspace(workspaceId);

// Messages of a deleted account stay (shown without a sender) so conversations still read correctly.
export const handleUserDeleted = (userId) => messagesRepository.deleteReadsOfUser(userId);
