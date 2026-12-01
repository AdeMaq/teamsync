import mongoose from 'mongoose';

// How far one person has read in one channel. Unread = messages from others created after `lastReadAt`.
// One small document per person per channel, instead of a growing "readBy" list on every message.
// Index (user + channel, unique) is defined in database/migrations.
const channelReadSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  channel: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  lastReadAt: { type: Date, required: true },
});

export default mongoose.model('ChannelRead', channelReadSchema);
