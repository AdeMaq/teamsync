import { Server } from 'socket.io';
import { env } from '../config/env.js';
import logger from '../config/logger.js';
import { verifyAccessToken } from '../core/utils/generateToken.js';
import { registerBoardGateway } from './board.gateway.js';
import { registerChatGateway } from './chat.gateway.js';
import { registerNotificationGateway } from './notification.gateway.js';

// Every connected socket joins the room of its user, so a gateway can reach all of one person's tabs.
export const userRoom = (userId) => `user:${userId}`;

// Socket.IO on the same HTTP server as the API. A socket must send the same access token the API uses:
//   io(url, { auth: { token } })
// A missing, invalid or expired token is refused with the message "unauthorized"; the client gets a fresh
// token through the API's refresh and connects again. Returns { io, close }.
export function initSockets(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL, credentials: true } });

  io.use((socket, next) => {
    try {
      const { sub } = verifyAccessToken(socket.handshake.auth?.token ?? '');
      socket.data.userId = sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(userRoom(socket.data.userId));
    logger.debug(`socket connected: user ${socket.data.userId}`);
  });

  const detach = [registerNotificationGateway(io), registerChatGateway(io), registerBoardGateway(io)].flat();

  const close = async () => {
    detach.forEach((off) => off());
    await io.close();
  };

  return { io, close };
}
