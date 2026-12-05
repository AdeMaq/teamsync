import { useSocketConnected } from '../../../shared/hooks/useSocket';
import { useActiveWorkspace } from '../../workspaces';
import { useListChannelsQuery } from '../api/messageApi';

const POLL_MS = 30_000; // only while the live connection is down

// Unread messages across the active workspace's channels, for the sidebar badge.
export function useUnreadMessageCount() {
  const { active } = useActiveWorkspace();
  const connected = useSocketConnected();
  const { currentData } = useListChannelsQuery(active?._id, {
    skip: !active,
    pollingInterval: connected ? 0 : POLL_MS,
    skipPollingIfUnfocused: true,
  });
  return currentData?.reduce((total, channel) => total + channel.unreadCount, 0) ?? 0;
}
