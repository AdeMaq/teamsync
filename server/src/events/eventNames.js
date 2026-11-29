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
  // A notification was stored for someone (the socket gateway pushes it). payload: { userId, notification }
  NOTIFICATION_CREATED: 'notification.created',
  // Someone's notifications were read or deleted (their other tabs refresh). payload: { userId }
  NOTIFICATIONS_CHANGED: 'notifications.changed',
});
