import { io } from 'socket.io-client';

// The app's one Socket.IO connection. The app shell opens and closes it; features only listen (see
// shared/hooks/useSocket.js). Listeners are kept here rather than on the socket, so it does not matter whether
// a feature starts listening before or after the connection exists.
// The server checks the same access token the API uses. `getToken` is read on every (re)connect, so a token
// refreshed by the API client is picked up automatically.

// After a refused or dropped connection, try again this often. Any API call refreshes an expired access token,
// so the next try usually succeeds.
const RETRY_MS = 10_000;

let socket = null;
let retryTimer = null;
const eventHandlers = new Map(); // event name -> Set of handlers
const statusListeners = new Set();

const statusChanged = () => statusListeners.forEach((listener) => listener());

const scheduleRetry = () => {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => socket?.connect(), RETRY_MS);
};

export const connectSocket = (getToken) => {
  if (socket) return;
  socket = io(import.meta.env.VITE_SOCKET_URL, {
    auth: (send) => send({ token: getToken() }),
    transports: ['websocket'],
  });

  socket.on('connect', statusChanged);
  socket.on('disconnect', (reason) => {
    statusChanged();
    // The server ended it (password changed elsewhere, account deleted): socket.io will not retry by itself.
    if (reason === 'io server disconnect') scheduleRetry();
  });
  socket.on('connect_error', () => {
    statusChanged();
    scheduleRetry(); // e.g. "unauthorized" with an expired token
  });
  socket.onAny((event, payload) => eventHandlers.get(event)?.forEach((handler) => handler(payload)));
};

export const disconnectSocket = () => {
  clearTimeout(retryTimer);
  socket?.disconnect();
  socket = null;
  statusChanged();
};

export const isSocketConnected = () => Boolean(socket?.connected);

// Both return the function that stops listening.
export const subscribeToStatus = (listener) => {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
};

export const subscribeToEvent = (event, handler) => {
  if (!eventHandlers.has(event)) eventHandlers.set(event, new Set());
  eventHandlers.get(event).add(handler);
  return () => eventHandlers.get(event)?.delete(handler);
};

// For signals that are worthless late ("typing…"): dropped, not queued, while disconnected.
export const sendSocketSignal = (event, payload) => {
  if (socket?.connected) socket.volatile.emit(event, payload);
};
