import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isSocketConnected, subscribeToEvent, subscribeToStatus } from '../api/socketService';

// Whether the live connection is up. While it is not, screens fall back to polling.
export const useSocketConnected = () => useSyncExternalStore(subscribeToStatus, isSocketConnected);

// Calls `handler` for every `event` the server pushes while the component is mounted. The handler may change
// between renders; the newest one is used.
export function useSocketEvent(event, handler) {
  const latest = useRef(handler);

  useEffect(() => {
    latest.current = handler;
  });

  useEffect(() => subscribeToEvent(event, (payload) => latest.current(payload)), [event]);
}
