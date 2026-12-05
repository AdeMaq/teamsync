import { useCallback, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { baseApi } from '../api/baseApi';
import { useSocketConnected, useSocketEvent } from './useSocket';

// Someone changed a task or a comment: mark what is cached out of date. What is on screen refetches now, the
// rest when next opened. Mounted once, by the app shell.
export function useLiveBoards() {
  const dispatch = useDispatch();
  const connected = useSocketConnected();
  const invalidate = useCallback((tags) => dispatch(baseApi.util.invalidateTags(tags)), [dispatch]);

  useSocketEvent('board:tasks', ({ workspaceId, projectId }) => {
    invalidate([
      { type: 'Tasks', id: projectId }, // the board
      { type: 'Tasks', id: `counts-${workspaceId}` }, // project cards
      'Dashboard',
    ]);
  });

  useSocketEvent('board:comments', ({ taskId }) => invalidate([{ type: 'Comments', id: taskId }, 'Dashboard']));

  // Catch up on anything missed while disconnected.
  useEffect(() => {
    if (connected) invalidate(['Tasks', 'Comments', 'Dashboard']);
  }, [connected, invalidate]);
}
