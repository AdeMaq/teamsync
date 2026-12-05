// Events one module emits and others listen to. The emitter never knows who listens.
export const EVENTS = Object.freeze({
  USER_DELETED: 'user.deleted', // payload: { userId }
  PASSWORD_CHANGED: 'user.password_changed', // payload: { userId }
  // A platform admin suspended the account: its sessions end (auth) and its sockets close.
  USER_SUSPENDED: 'user.suspended', // payload: { userId }
  // Projects, tasks, comments and messages of a workspace must listen for this and delete their own data.
  WORKSPACE_DELETED: 'workspace.deleted', // payload: { workspaceId }
  // Someone was removed from, or left, a workspace. Modules that tie people to things inside it clean up.
  WORKSPACE_MEMBER_REMOVED: 'workspace.member_removed', // payload: { workspaceId, userId }
  // Tasks (and later comments) of a project must listen for this and delete their own data.
  // Tasks were deleted (one, or all of a project's). Comments of those tasks must listen and delete themselves.
  TASK_DELETED: 'task.deleted', // payload: { taskIds }
  PROJECT_DELETED: 'project.deleted', // payload: { projectId, workspaceId }
  // Someone was given a task (on create, or the assignee changed). Notifications listen.
  // payload: { workspaceId, projectId, taskId, taskTitle, assigneeId, actorId }
  TASK_ASSIGNED: 'task.assigned',
  // A comment was posted. `followerIds` = the task's creator and assignees; `mentionIds` = people @mentioned.
  // payload: { workspaceId, projectId, taskId, taskTitle, commentId, authorId, excerpt, followerIds, mentionIds }
  COMMENT_ADDED: 'comment.added',
  // An edited comment now mentions people it did not before. payload: as COMMENT_ADDED, with only the new mentionIds.
  COMMENT_MENTIONS_ADDED: 'comment.mentions_added',
  // A task or a comment was saved: open boards and task dialogs refresh. The socket gateway delivers to the
  // workspace's members. Only ids are sent; screens reload through the API.
  TASK_CHANGED: 'task.changed', // payload: { workspaceId, projectId, taskId, action: 'created'|'updated'|'moved'|'deleted' }
  COMMENT_CHANGED: 'comment.changed', // payload: { workspaceId, taskId, action: 'created'|'updated'|'deleted' }
  // A notification was stored for someone (the socket gateway pushes it). payload: { userId, notification }
  NOTIFICATION_CREATED: 'notification.created',
  // Someone's notifications were read or deleted (their other tabs refresh). payload: { userId }
  NOTIFICATIONS_CHANGED: 'notifications.changed',
  // ---- Chat (messages module). `recipients` = the user ids who can see the channel; the socket gateway delivers.
  CHANNEL_CREATED: 'chat.channel_created', // payload: { recipients, channel }
  CHANNEL_UPDATED: 'chat.channel_updated', // payload: { recipients, channel }
  CHANNEL_DELETED: 'chat.channel_deleted', // payload: { recipients, workspaceId, channelId }
  MESSAGE_CREATED: 'chat.message_created', // payload: { recipients, message }
  MESSAGE_UPDATED: 'chat.message_updated', // payload: { recipients, message }
  MESSAGE_DELETED: 'chat.message_deleted', // payload: { recipients, message, messageId }
  CHANNEL_READ: 'chat.channel_read', // payload: { userId, channelId }  (the reader's other tabs)
  // Someone should hear about a chat message: people @mentioned, and the other side of a direct message.
  // payload: { workspaceId, channelId, channelLabel, messageId, authorId, excerpt, mentionIds, directRecipientIds }
  CHAT_NOTIFY: 'chat.notify',
});
