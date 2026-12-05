import { useState } from 'react';
import Avatar from '../../../shared/ui/Avatar';
import { PlusIcon } from '../../../shared/ui/icons';
import { parseApiError } from '../../../shared/api/errors';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { useCreateChannelMutation, useOpenDirectMutation } from '../api/messageApi';
import { channelTitle, splitChannels } from '../utils';
import ChannelForm from './ChannelForm';

function SectionHeader({ title, label, open, onToggle }) {
  return (
    <div className="flex items-center justify-between px-2">
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-dash-muted">{title}</h2>
      <button
        type="button"
        onClick={onToggle}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className="rounded-lg p-1 text-dash-muted hover:bg-white/[0.05] hover:text-dash-text"
      >
        <PlusIcon size={14} />
      </button>
    </div>
  );
}

function ChannelButton({ channel, selected, onSelect }) {
  const unread = !selected && channel.unreadCount > 0;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(channel._id)}
        aria-current={selected ? 'true' : undefined}
        className={`flex w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left text-sm transition-colors ${
          selected
            ? 'border-dash-teal/30 bg-dash-teal/10 text-dash-text'
            : 'border-transparent hover:border-dash-border'
        } ${unread ? 'font-semibold text-dash-text' : selected ? '' : 'text-dash-muted'}`}
      >
        {channel.type === 'direct' && (
          <Avatar name={channel.otherMember?.name ?? '?'} src={assetUrl(channel.otherMember?.avatar)} size="xs" />
        )}
        <span className="min-w-0 flex-1 truncate">{channelTitle(channel)}</span>
        {unread && (
          <span
            className="flex h-5 min-w-5 items-center justify-center rounded-full bg-dash-teal px-1.5 text-[11px] font-bold text-dash-bg"
            aria-label={`${channel.unreadCount} unread`}
          >
            {channel.unreadCount > 99 ? '99+' : channel.unreadCount}
          </span>
        )}
      </button>
    </li>
  );
}

// The conversations of the workspace, with creating a channel and starting a direct message.
// `others` is the workspace's members without you.
export default function ChannelList({ workspaceId, channels, others, selectedId, onSelect }) {
  const [adding, setAdding] = useState(null); // 'channel' | 'direct' | null
  const [error, setError] = useState('');
  const [createChannel] = useCreateChannelMutation();
  const [openDirect, { isLoading: opening }] = useOpenDirectMutation();
  const { publicChannels, directChannels } = splitChannels(channels);

  const toggle = (what) => {
    setError('');
    setAdding((current) => (current === what ? null : what));
  };

  const startDirect = async (userId) => {
    try {
      const channel = await openDirect({ workspaceId, userId }).unwrap();
      setAdding(null);
      onSelect(channel._id);
    } catch (err) {
      setError(parseApiError(err).message);
    }
  };

  return (
    <nav aria-label="Conversations" className="h-full overflow-y-auto p-3">
      <SectionHeader title="Channels" label="New channel" open={adding === 'channel'} onToggle={() => toggle('channel')} />
      {adding === 'channel' && (
        <div className="mt-2 rounded-xl border border-dash-border bg-dash-inset p-3">
          <ChannelForm
            submitLabel="Create"
            onCancel={() => setAdding(null)}
            onSubmit={async (values) => {
              const channel = await createChannel({ workspaceId, ...values }).unwrap();
              setAdding(null);
              onSelect(channel._id);
            }}
          />
        </div>
      )}
      <ul className="mt-1 space-y-0.5">
        {publicChannels.map((c) => (
          <ChannelButton key={c._id} channel={c} selected={c._id === selectedId} onSelect={onSelect} />
        ))}
      </ul>

      <div className="mt-5">
        <SectionHeader
          title="Direct messages"
          label="New direct message"
          open={adding === 'direct'}
          onToggle={() => toggle('direct')}
        />
        {adding === 'direct' && (
          <div className="mt-2 rounded-xl border border-dash-border bg-dash-inset p-1">
            {others.length === 0 ? (
              <p className="p-2 text-xs text-dash-muted">Invite someone to the workspace to message them.</p>
            ) : (
              <ul className="max-h-48 overflow-y-auto" aria-label="People to message">
                {others.map(({ user }) => (
                  <li key={user._id}>
                    <button
                      type="button"
                      disabled={opening}
                      onClick={() => startDirect(user._id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-dash-text hover:bg-white/[0.05] disabled:opacity-50"
                    >
                      <Avatar name={user.name} src={assetUrl(user.avatar)} size="xs" />
                      <span className="truncate">{user.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="p-2 text-xs text-red-400">{error}</p>}
          </div>
        )}
        <ul className="mt-1 space-y-0.5">
          {directChannels.map((c) => (
            <ChannelButton key={c._id} channel={c} selected={c._id === selectedId} onSelect={onSelect} />
          ))}
        </ul>
        {directChannels.length === 0 && adding !== 'direct' && (
          <p className="px-2 py-1 text-xs text-dash-muted">No direct messages yet.</p>
        )}
      </div>
    </nav>
  );
}
