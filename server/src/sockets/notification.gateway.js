import { eventBus } from '../events/eventBus.js';
import { EVENTS } from '../events/eventNames.js';

const room = (userId) => `user:${userId}`;

// Server -> client events (the client never sends anything here):
//   'notification:new'      { notification }  a notification was created for you (same shape as GET /notifications)
//   'notifications:changed' {}                you read or deleted notifications in another tab
// Also signs a person's sockets out when their sessions end (password changed, account suspended or deleted).
// Returns the functions that detach it from the event bus.
export function registerNotificationGateway(io) {
  const disconnect = ({ userId }) => {
    io.in(room(userId)).disconnectSockets(true);
  };

  return [
    eventBus.on(EVENTS.NOTIFICATION_CREATED, ({ userId, notification }) => {
      io.to(room(userId)).emit('notification:new', { notification });
    }),
    eventBus.on(EVENTS.NOTIFICATIONS_CHANGED, ({ userId }) => {
      io.to(room(userId)).emit('notifications:changed', {});
    }),
    eventBus.on(EVENTS.PASSWORD_CHANGED, disconnect),
    eventBus.on(EVENTS.USER_DELETED, disconnect),
    eventBus.on(EVENTS.USER_SUSPENDED, disconnect),
  ];
}
