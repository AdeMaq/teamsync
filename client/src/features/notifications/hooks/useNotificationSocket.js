import { useCallback, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { useSocketConnected, useSocketEvent } from '../../../shared/hooks/useSocket';
import { notificationApi } from '../api/notificationApi';

// Refreshes the notification cache when the server pushes a change ('notification:new',
// 'notifications:changed'). Returns whether the socket is connected, so the bell can stop polling.
export function useNotificationSocket() {
  const dispatch = useDispatch();
  const connected = useSocketConnected();
  const refresh = useCallback(() => dispatch(notificationApi.util.invalidateTags(['Notifications'])), [dispatch]);

  useSocketEvent('notification:new', refresh);
  useSocketEvent('notifications:changed', refresh);

  useEffect(() => {
    if (connected) refresh(); // catch up on anything that arrived while disconnected
  }, [connected, refresh]);

  return connected;
}
