const { ensureCollection, dropIndexes } = require('../helpers.cjs');

// Chat: channels, read markers, and the notification clean-ups for chat.
module.exports = {
  async up(db) {
    await ensureCollection(db, 'channels');
    const channels = db.collection('channels');
    // One public channel per name in a workspace (also makes creating "#general" safe to repeat).
    await channels.createIndex(
      { workspace: 1, name: 1 },
      { name: 'workspace_publicName_unique', unique: true, partialFilterExpression: { type: 'public' } }
    );
    // One direct conversation per pair of people in a workspace.
    await channels.createIndex(
      { workspace: 1, dmKey: 1 },
      { name: 'workspace_dmKey_unique', unique: true, partialFilterExpression: { type: 'direct' } }
    );
    // "My direct conversations".
    await channels.createIndex({ workspace: 1, members: 1 }, { name: 'workspace_members_1' });

    await ensureCollection(db, 'channelreads');
    const reads = db.collection('channelreads');
    await reads.createIndex({ user: 1, channel: 1 }, { name: 'user_channel_unique', unique: true });
    await reads.createIndex({ workspace: 1 }, { name: 'workspace_1' });
    await reads.createIndex({ channel: 1 }, { name: 'channel_1' });

    const notifications = db.collection('notifications');
    await notifications.createIndex({ 'meta.channelId': 1 }, { name: 'meta_channelId_1', sparse: true });
    await notifications.createIndex({ 'meta.messageId': 1 }, { name: 'meta_messageId_1', sparse: true });
  },

  async down(db) {
    await dropIndexes(db, 'channels', ['workspace_publicName_unique', 'workspace_dmKey_unique', 'workspace_members_1']);
    await dropIndexes(db, 'channelreads', ['user_channel_unique', 'workspace_1', 'channel_1']);
    await dropIndexes(db, 'notifications', ['meta_channelId_1', 'meta_messageId_1']);
  },
};
