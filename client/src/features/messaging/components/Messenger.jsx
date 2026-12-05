import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import ActionButton from '../../../shared/ui/ActionButton';
import Card from '../../../shared/ui/Card';
import Spinner from '../../../shared/ui/Spinner';
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery';
import { selectCurrentUser } from '../../auth';
import { useActiveWorkspace, useGetWorkspaceQuery } from '../../workspaces';
import { useListChannelsQuery } from '../api/messageApi';
import ChannelList from './ChannelList';
import ChatWindow from './ChatWindow';

// The Messages screen for the active workspace. The open conversation is in the address (?channel=<id>), so
// notifications can link to it. Wide screens show the list beside the conversation (#general if none is
// chosen); narrow ones show one or the other.
export default function Messenger() {
  const { active } = useActiveWorkspace(); // always set here (WorkspaceGate)
  const me = useSelector(selectCurrentUser)?._id;
  const wide = useMediaQuery('(min-width: 1024px)');
  const [params, setParams] = useSearchParams();
  const wanted = params.get('channel');

  const { currentData: channels, isError, refetch } = useListChannelsQuery(active?._id, {
    skip: !active,
    refetchOnMountOrArgChange: true,
  });
  const { data: workspace } = useGetWorkspaceQuery(active?._id, { skip: !active });
  const members = workspace?.members ?? [];

  if (!channels) {
    if (!isError) return <Spinner />;
    return (
      <Card className="max-w-2xl p-5">
        <h2 className="font-display text-lg font-semibold text-dash-text">Could not load your conversations</h2>
        <p className="mt-1 text-sm text-dash-muted">Check your connection and try again.</p>
        <ActionButton className="mt-4" onClick={refetch}>
          Try again
        </ActionButton>
      </Card>
    );
  }

  // An unknown id (deleted channel, or another workspace's) falls back to the default.
  const found = channels.find((c) => c._id === wanted);
  const selected = found ?? (wide ? (channels.find((c) => c.isDefault) ?? null) : null);
  const select = (channelId) => setParams({ channel: channelId });
  const back = () => setParams({});

  return (
    // The window below the 84px top bar, minus the page padding: only the panes scroll.
    <Card className="flex h-[calc(100dvh-128px)] min-h-96 overflow-hidden">
      {(wide || !selected) && (
        <div className="w-full lg:w-64 lg:shrink-0 lg:border-r lg:border-dash-border">
          <ChannelList
            key={active._id}
            workspaceId={active._id}
            channels={channels}
            others={members.filter((m) => m.user._id !== me)}
            selectedId={selected?._id}
            onSelect={select}
          />
        </div>
      )}
      {selected && (
        <div className="min-w-0 flex-1">
          <ChatWindow
            key={selected._id}
            workspaceId={active._id}
            channel={selected}
            members={members}
            me={me}
            role={active.myRole}
            onBack={back}
          />
        </div>
      )}
    </Card>
  );
}
