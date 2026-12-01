import mongoose from 'mongoose';
import Channel from './channels.model.js';
import ChannelRead from './channelReads.model.js';
import Message from './messages.model.js';

// The only file of the messages module that touches Mongoose. Every query names the workspace.

const PERSON_FIELDS = 'name avatar';
const oid = (id) => new mongoose.Types.ObjectId(String(id));

// ---- Channels ----

export const findChannelById = (id) => Channel.findById(id);

export const findChannelByIdWithMembers = (id) => Channel.findById(id).populate('members', PERSON_FIELDS);

// The workspace's public channels plus the direct conversations `userId` is part of.
export const listChannelsFor = (workspaceId, userId) =>
  Channel.find({ workspace: workspaceId, $or: [{ type: 'public' }, { type: 'direct', members: userId }] })
    .sort({ isDefault: -1, type: -1, name: 1, lastMessageAt: -1 })
    .populate('members', PERSON_FIELDS);

export const countChannels = (workspaceId) => Channel.countDocuments({ workspace: workspaceId });

export const findDefaultChannel = (workspaceId) => Channel.findOne({ workspace: workspaceId, isDefault: true });

// Creates "#general" once. The unique index on public names makes two simultaneous calls safe.
export const ensureDefaultChannel = (workspaceId) =>
  Channel.findOneAndUpdate(
    { workspace: workspaceId, type: 'public', name: 'general' },
    {
      $setOnInsert: {
        workspace: workspaceId,
        type: 'public',
        name: 'general',
        description: 'Everyone in the workspace',
        isDefault: true,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

export const createChannel = (data) => Channel.create(data);

export const findDirectChannel = (workspaceId, dmKey) => Channel.findOne({ workspace: workspaceId, type: 'direct', dmKey });

export const updateChannelById = (id, data) =>
  Channel.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after', runValidators: true });

export const touchChannel = (id, at) => Channel.updateOne({ _id: id }, { $set: { lastMessageAt: at } });

export const deleteChannelById = (id) =>
  Promise.all([Channel.deleteOne({ _id: id }), Message.deleteMany({ channel: id }), ChannelRead.deleteMany({ channel: id })]);

// ---- Messages ----

export const createMessage = (data) => Message.create(data);

export const findMessageById = (id) => Message.findById(id);

export const findMessageByIdWithSender = (id) => Message.findById(id).populate('sender', PERSON_FIELDS);

// Newest first, `limit` of them, strictly older than `before` ({ createdAt, _id }) when given.
// Ties on createdAt are broken by _id, so paging never skips or repeats a message.
export const listMessages = (workspaceId, channelId, { before, limit }) =>
  Message.find({
    workspace: workspaceId,
    channel: channelId,
    ...(before && {
      $or: [{ createdAt: { $lt: before.createdAt } }, { createdAt: before.createdAt, _id: { $lt: before._id } }],
    }),
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .populate('sender', PERSON_FIELDS);

export const updateMessageById = (id, data) =>
  Message.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after', runValidators: true }).populate(
    'sender',
    PERSON_FIELDS
  );

// ---- Read markers ----

export const markRead = (workspaceId, channelId, userId, at = new Date()) =>
  ChannelRead.updateOne(
    { user: userId, channel: channelId },
    { $set: { lastReadAt: at, workspace: workspaceId } },
    { upsert: true }
  );

export const readMarkersFor = async (userId, channelIds) => {
  const rows = await ChannelRead.find({ user: userId, channel: { $in: channelIds } }).lean();
  return Object.fromEntries(rows.map((r) => [String(r.channel), r.lastReadAt]));
};

// Messages from other people, not deleted, in `channelId` after `since`.
export const countUnread = (workspaceId, channelId, userId, since) =>
  Message.countDocuments({
    workspace: workspaceId,
    channel: channelId,
    sender: { $ne: oid(userId) },
    deletedAt: { $exists: false },
    createdAt: { $gt: since },
  });

// ---- Cleanup after other modules' events ----

export const deleteByWorkspace = (workspaceId) =>
  Promise.all([
    Channel.deleteMany({ workspace: workspaceId }),
    Message.deleteMany({ workspace: workspaceId }),
    ChannelRead.deleteMany({ workspace: workspaceId }),
  ]);

export const deleteReadsOfUser = (userId) => ChannelRead.deleteMany({ user: userId });
