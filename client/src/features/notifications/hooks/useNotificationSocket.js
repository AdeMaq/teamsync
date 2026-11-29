import { useEffect, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { connectSocket, disconnectSocket, getSocket } from '../../../shared/api/socketService';
import { selectAccessToken } from '../../auth';
import { notificationApi } from '../api/notificationApi';

// After a refused or dropped connection, try again this often. Meanwhile the bell falls back to polling, and
// any API call refreshes an expired access token, so the next try usually succeeds.
const RETRY_MS = 10_000;

// Keeps the socket open while the person is logged in and refreshes the notification cache when the server
// pushes a change ('notification:new', 'notifications:changed'). Returns whether the socket is connected,
// so the bell can stop polling.
export function useNotificationSocket() {
  const dispatch = useDispatch();
  const store = useStore();
  const loggedIn = useSelector((state) => Boolean(selectAccessToken(state)));
  const [connected, setConnected] = useState(() => Boolean(getSocket()?.connected));

  useEffect(() => {
    if (!loggedIn) return undefined;

    const socket = connectSocket(() => selectAccessToken(store.getState()));
    let retry = null;

    const refresh = () => dispatch(notificationApi.util.invalidateTags(['Notifications']));
    const scheduleRetry = () => {
      clearTimeout(retry);
      retry = setTimeout(() => socket.connect(), RETRY_MS);
    };

    const onConnect = () => {
      setConnected(true);
      refresh(); // catch up on anything that arrived while disconnected
    };
    const onDisconnect = (reason) => {
      setConnected(false);
      // The server ended it (password changed elsewhere, account deleted): socket.io will not retry by itself.
      if (reason === 'io server disconnect') scheduleRetry();
    };
    const onConnectError = () => {
      setConnected(false);
      scheduleRetry(); // e.g. "unauthorized" with an expired token
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('notification:new', refresh);
    socket.on('notifications:changed', refresh);

    return () => {
      clearTimeout(retry);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('notification:new', refresh);
      socket.off('notifications:changed', refresh);
      disconnectSocket(); // logged out, or the app shell went away
    };
  }, [loggedIn, dispatch, store]);

  return loggedIn && connected;
}
