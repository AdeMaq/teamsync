import { eventBus } from '../events/eventBus.js';
import { EVENTS } from '../events/eventNames.js';
import logger from '../config/logger.js';
import { typingAudience } from '../modules/messages/index.js';

const room = (userId) => `user:${userId}`;
const toRooms = (userIds) => userIds.map(room);

// Ids sent by the browser are checked before any database lookup.
const OBJECT_ID = /^[a-f0-9]{24}$/i;
// A person's typing signal is forwarded at most this often per channel (the client sends it while typing).
const TYPING_THROTTLE_MS = 1500;

// Chat events. The server always decides who receives what: every push goes to the personal rooms of the
// people who can see the channel (`recipients`, computed by the messages module). Nobody joins channel rooms.
//
// Server -> client:
//   'chat:message' { action: 'created' | 'updated' | 'deleted', message }   (message.channel, message.workspace)
//   'chat:channel' { action: 'created' | 'updated', channel } | { action: 'deleted', workspaceId, channelId }
//   'chat:read'    { channelId }                                    you read the channel in another tab
//   'chat:typing'  { workspaceId, channelId, user: { _id, name } }  someone is typing
// Client -> server:
//   'chat:typing'  { channelId }
// Returns the functions that detach it from the event bus.
export function registerChatGateway(io) {
  io.on('connection', (socket) => {
    const lastTyping = new Map();

    socket.on('chat:typing', async (payload) => {
      const channelId = String(payload?.channelId ?? '');
      if (!OBJECT_ID.test(channelId)) return;

      const now = Date.now();
      if (now - (lastTyping.get(channelId) ?? 0) < TYPING_THROTTLE_MS) return;
      lastTyping.set(channelId, now);

      try {
        const audience = await typingAudience(socket.data.userId, channelId);
        if (!audience?.user || !audience.recipients.length) return; // no access, or nobody else to tell
        io.to(toRooms(audience.recipients)).emit('chat:typing', {
          workspaceId: audience.workspaceId,
          channelId: audience.channelId,
          user: { _id: audience.user._id, name: audience.user.name },
        });
      } catch (err) {
        logger.warn(`chat:typing failed: ${err.message}`);
      }
    });
  });

  const push = (event, action) => ({ recipients, ...rest }) => {
    if (recipients?.length) io.to(toRooms(recipients)).emit(event, { action, ...rest });
  };

  return [
    eventBus.on(EVENTS.MESSAGE_CREATED, push('chat:message', 'created')),
    eventBus.on(EVENTS.MESSAGE_UPDATED, push('chat:message', 'updated')),
    eventBus.on(EVENTS.MESSAGE_DELETED, ({ recipients, message }) => push('chat:message', 'deleted')({ recipients, message })),
    eventBus.on(EVENTS.CHANNEL_CREATED, push('chat:channel', 'created')),
    eventBus.on(EVENTS.CHANNEL_UPDATED, push('chat:channel', 'updated')),
    eventBus.on(EVENTS.CHANNEL_DELETED, push('chat:channel', 'deleted')),
    eventBus.on(EVENTS.CHANNEL_READ, ({ userId, channelId }) => {
      io.to(room(userId)).emit('chat:read', { channelId });
    }),
  ];
}
