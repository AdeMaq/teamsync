import { io } from 'socket.io-client';

// The app's one Socket.IO connection. Features subscribe to events on it; they never open their own.
// The server checks the same access token the API uses. `getToken` is read on every (re)connect, so a token
// refreshed by the API client is picked up automatically.
let socket = null;

export const connectSocket = (getToken) => {
  if (socket) return socket;
  socket = io(import.meta.env.VITE_SOCKET_URL, {
    auth: (send) => send({ token: getToken() }),
    transports: ['websocket'],
  });
  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  socket?.disconnect();
  socket = null;
};
