import { useEffect, useState } from 'react';
import ActionButton from '../../../shared/ui/ActionButton';
import Avatar from '../../../shared/ui/Avatar';
import Spinner from '../../../shared/ui/Spinner';
import { parseApiError } from '../../../shared/api/errors';
import { sendSocketSignal } from '../../../shared/api/socketService';
import { useDocumentVisible } from '../../../shared/hooks/useDocumentVisible';
import { useSocketConnected } from '../../../shared/hooks/useSocket';
import { assetUrl } from '../../../shared/utils/assetUrl';
import {
  useDeleteChannelMutation,
  useListMessagesQuery,
  useMarkChannelReadMutation,
  useSendMessageMutation,
  useUpdateChannelMutation,
} from '../api/messageApi';
import { useTypingNames } from '../hooks/useTypingNames';
import { channelTitle, typingText } from '../utils';
import ChannelForm from './ChannelForm';
import MessageInput from './MessageInput';
import MessageList from './MessageList';

const POLL_MS = 10_000; // only while the live connection is down

const linkButton = 'text-xs text-dash-muted hover:text-dash-text disabled:opacity-50';

// The title bar, with renaming and deleting for those the server says can manage the channel.
function ChatHeader({ workspaceId, channel, onBack }) {
  const [mode, setMode] = useState(null); // 'edit' | 'delete' | null
  const [error, setError] = useState('');
  const [updateChannel] = useUpdateChannelMutation();
  const [deleteChannel, { isLoading: deleting }] = useDeleteChannelMutation();

  const handleDelete = async () => {
    try {
      await deleteChannel({ id: channel._id, workspaceId }).unwrap();
      onBack();
    } catch (err) {
      setError(parseApiError(err).message);
    }
  };

  return (
    <header className="border-b border-dash-border px-4 py-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className={`${linkButton} lg:hidden`} aria-label="Back to conversations">
          ←
        </button>
        {channel.type === 'direct' && (
          <Avatar name={channel.otherMember?.name ?? '?'} src={assetUrl(channel.otherMember?.avatar)} size="sm" />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-base font-semibold text-dash-text">{channelTitle(channel)}</h2>
          {channel.description && <p className="truncate text-xs text-dash-muted">{channel.description}</p>}
        </div>
        {channel.canManage && (
          <div className="flex shrink-0 gap-3">
            <button type="button" className={linkButton} onClick={() => setMode(mode === 'edit' ? null : 'edit')}>
              Edit
            </button>
            <button type="button" className={linkButton} onClick={() => setMode(mode === 'delete' ? null : 'delete')}>
              Delete
            </button>
          </div>
        )}
      </div>

      {mode === 'edit' && (
        <div className="mt-3 max-w-md">
          <ChannelForm
            channel={channel}
            submitLabel="Save"
            onCancel={() => setMode(null)}
            onSubmit={async (values) => {
              await updateChannel({ id: channel._id, workspaceId, ...values }).unwrap();
              setMode(null);
            }}
          />
        </div>
      )}

      {mode === 'delete' && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-dash-text">Delete #{channel.name} and all its messages? This cannot be undone.</p>
          <ActionButton variant="danger" loading={deleting} onClick={handleDelete}>
            Delete channel
          </ActionButton>
          <ActionButton disabled={deleting} onClick={() => setMode(null)}>
            Keep
          </ActionButton>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      )}
    </header>
  );
}

// One conversation. Mount it keyed by the channel id, so nothing carries over between conversations.
// `members` is the workspace's member list (for mention highlighting and picking).
export default function ChatWindow({ workspaceId, channel, members, me, role, onBack }) {
  const connected = useSocketConnected();
  const visible = useDocumentVisible();
  const typing = useTypingNames(channel._id);
  const { data, isLoading, isError, refetch } = useListMessagesQuery(channel._id, {
    pollingInterval: connected ? 0 : POLL_MS,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });
  const [sendMessage] = useSendMessageMutation();
  const [markRead] = useMarkChannelReadMutation();

  // Seen: on opening, on coming back to the tab, and when a message arrives while it is open.
  const { _id: channelId, unreadCount } = channel;
  useEffect(() => {
    if (visible && unreadCount > 0) markRead({ id: channelId, workspaceId });
  }, [visible, unreadCount, channelId, workspaceId, markRead]);

  // Who can be @mentioned: not yourself, and in a direct conversation only the other person.
  const isDirect = channel.type === 'direct';
  const mentionable = members.filter(
    (m) => m.user._id !== me && (!isDirect || m.user._id === channel.otherMember?._id)
  );
  // A direct conversation whose other person left the workspace: there is nobody to write to.
  const alone = isDirect && members.length > 0 && mentionable.length === 0;

  return (
    <section aria-label={channelTitle(channel)} className="flex h-full min-h-0 flex-col">
      <ChatHeader workspaceId={workspaceId} channel={channel} onBack={onBack} />

      {isLoading ? (
        <Spinner className="flex-1" />
      ) : isError && !data ? (
        <div className="flex-1 p-5 text-center">
          <p className="text-sm text-dash-muted">Could not load the messages.</p>
          <ActionButton className="mt-3" onClick={refetch}>
            Try again
          </ActionButton>
        </div>
      ) : (
        <MessageList
          channelId={channel._id}
          messages={data?.messages ?? []}
          hasMore={Boolean(data?.hasMore)}
          me={me}
          role={role}
          members={members}
          mentionable={mentionable}
        />
      )}

      <footer className="border-t border-dash-border px-3 pb-2 pt-3">
        {alone ? (
          <p className="pb-1 text-center text-sm text-dash-muted">
            {channel.otherMember?.name ?? 'This person'} is no longer in this workspace.
          </p>
        ) : (
          <MessageInput
            label={`Message ${channelTitle(channel)}`}
            placeholder={`Message ${channelTitle(channel)}`}
            members={mentionable}
            onTyping={() => sendSocketSignal('chat:typing', { channelId: channel._id })}
            onSubmit={(content, mentions) => sendMessage({ channelId: channel._id, content, mentions }).unwrap()}
          />
        )}
        <p className="mt-1 h-4 truncate text-xs text-dash-muted" aria-live="polite">
          {typingText(typing)}
        </p>
      </footer>
    </section>
  );
}
