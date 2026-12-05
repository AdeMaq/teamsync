import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSocketConnected, useSocketEvent } from '../../../shared/hooks/useSocket';
import { selectCurrentUser } from '../../auth';
import { useActiveWorkspace } from '../../workspaces';
import { messageApi } from '../api/messageApi';
import { replaceMessage, upsertMessage } from '../utils';

// Applies what the server pushes to the cached chat data, so open screens and unread badges stay current.
// Mounted once, by the app shell.
export function useChatSync() {
  const dispatch = useDispatch();
  const me = useSelector(selectCurrentUser)?._id;
  const { active } = useActiveWorkspace();
  const connected = useSocketConnected();

  const refetchChannels = (workspaceId) =>
    dispatch(messageApi.util.invalidateTags([{ type: 'Channels', id: workspaceId }]));
  const patchChannels = (workspaceId, change) =>
    dispatch(messageApi.util.updateQueryData('listChannels', workspaceId, change));

  useSocketEvent('chat:message', ({ action, message }) => {
    dispatch(
      messageApi.util.updateQueryData('listMessages', message.channel, (draft) => {
        if (action === 'created') upsertMessage(draft.messages, message);
        else replaceMessage(draft.messages, message);
      })
    );

    if (action === 'deleted') refetchChannels(message.workspace); // it may have been counted as unread
    if (action !== 'created') return;

    let known = true;
    patchChannels(message.workspace, (draft) => {
      const channel = draft.find((c) => c._id === message.channel);
      if (!channel) {
        known = false;
        return;
      }
      channel.lastMessageAt = message.createdAt;
      if (message.senderId !== me) channel.unreadCount += 1; // the open channel clears it again at once
    });
    if (!known) refetchChannels(message.workspace);
  });

  // Created, renamed or deleted.
  useSocketEvent('chat:channel', (event) => refetchChannels(event.channel?.workspace ?? event.workspaceId));

  // Read in another tab.
  useSocketEvent('chat:read', ({ channelId }) => {
    if (!active) return;
    patchChannels(active._id, (draft) => {
      const channel = draft.find((c) => c._id === channelId);
      if (channel) channel.unreadCount = 0;
    });
  });

  // Catch up on anything missed while disconnected.
  useEffect(() => {
    if (connected) dispatch(messageApi.util.invalidateTags(['Channels', 'Messages']));
  }, [connected, dispatch]);
}
