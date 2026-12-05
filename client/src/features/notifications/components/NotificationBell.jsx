import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import Avatar from '../../../shared/ui/Avatar';
import Spinner from '../../../shared/ui/Spinner';
import { BellIcon, CloseIcon } from '../../../shared/ui/icons';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { formatRelative } from '../../../shared/utils/formatDate';
import { selectWorkspace } from '../../workspaces';
import {
  UNREAD_POLL_MS,
  useDeleteNotificationMutation,
  useGetUnreadCountQuery,
  useListNotificationsQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from '../api/notificationApi';
import { useNotificationSocket } from '../hooks/useNotificationSocket';

const iconButton =
  'flex h-9 items-center justify-center rounded-xl border border-dash-border bg-dash-card text-dash-muted ' +
  'transition-colors hover:border-[#2F3A5C] hover:text-dash-text';

// The sentence for one notification. The server stores the parts; the name is the sender's current name.
function Sentence({ notification: n }) {
  const who = <span className="font-semibold text-dash-text">{n.sender?.name ?? 'Someone'}</span>;
  const what = <span className="font-medium text-dash-text">{n.title}</span>;

  const quote = <span className="text-dash-muted">“{n.message}”</span>;

  if (n.type === 'task_assigned') return <>{who} assigned you {what}</>;
  if (n.type === 'message') {
    return (
      <>
        {who} sent you a message: {quote}
      </>
    );
  }
  if (n.type === 'mention') {
    // Chat mentions carry the channel; its title is "#name" or "Direct message".
    const where = !n.meta?.channelId ? <>on {what}</> : n.title.startsWith('#') ? <>in {what}</> : <>in a direct message</>;
    return (
      <>
        {who} mentioned you {where}: {quote}
      </>
    );
  }
  if (n.type === 'comment') {
    return (
      <>
        {who} commented on {what}: {quote}
      </>
    );
  }
  return (
    <>
      {what}: {n.message}
    </>
  );
}

function NotificationItem({ notification: n, onOpen }) {
  const [markRead] = useMarkNotificationReadMutation();
  const [remove, { isLoading: removing }] = useDeleteNotificationMutation();

  return (
    <li className={`group relative flex gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03] ${n.isRead ? '' : 'bg-dash-teal/[0.04]'}`}>
      <Avatar name={n.sender?.name ?? '?'} src={assetUrl(n.sender?.avatar)} size="sm" />
      <button
        type="button"
        onClick={() => {
          if (!n.isRead) markRead(n._id);
          onOpen(n);
        }}
        className="min-w-0 flex-1 text-left"
      >
        <p className="break-words text-sm leading-5 text-dash-muted">
          <Sentence notification={n} />
        </p>
        <p className="mt-0.5 text-xs text-dash-muted">{formatRelative(n.createdAt)}</p>
      </button>

      <div className="flex shrink-0 flex-col items-center gap-2">
        {!n.isRead && <span className="mt-1.5 h-2 w-2 rounded-full bg-dash-teal" aria-label="Unread" />}
        <button
          type="button"
          aria-label="Delete notification"
          disabled={removing}
          onClick={() => remove(n._id)}
          className="text-dash-muted opacity-0 transition-opacity hover:text-dash-text focus:opacity-100 group-hover:opacity-100"
        >
          <CloseIcon size={14} />
        </button>
      </div>
    </li>
  );
}

// The panel under the bell: the newest 20 notifications. Mounted only while open, so it fetches fresh each time.
function NotificationPanel({ onOpen }) {
  const { data, isLoading, isError, refetch } = useListNotificationsQuery({ limit: 20 }, { refetchOnMountOrArgChange: true });
  const [markAllRead, { isLoading: marking }] = useMarkAllNotificationsReadMutation();

  const notifications = data?.notifications ?? [];

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 top-11 z-30 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-dash-border bg-dash-card shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-dash-border px-4 py-3">
        <h2 className="font-display text-base font-semibold text-dash-text">Notifications</h2>
        {data?.unreadCount > 0 && (
          <button
            type="button"
            disabled={marking}
            onClick={() => markAllRead()}
            className="text-xs font-medium text-dash-teal hover:underline disabled:opacity-50"
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="max-h-[420px] overflow-y-auto">
        {isLoading ? (
          <div className="py-6">
            <Spinner />
          </div>
        ) : isError ? (
          <p className="px-4 py-6 text-center text-sm text-dash-muted">
            Could not load notifications.{' '}
            <button type="button" onClick={refetch} className="text-dash-teal hover:underline">
              Try again
            </button>
          </p>
        ) : notifications.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-dash-muted">
            You are all caught up. Assignments, comments, messages and mentions will show up here.
          </p>
        ) : (
          <ul className="divide-y divide-dash-border">
            {notifications.map((n) => (
              <NotificationItem key={n._id} notification={n} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </div>

      {data?.total > notifications.length && (
        <p className="border-t border-dash-border px-4 py-2 text-center text-xs text-dash-muted">
          Showing the newest {notifications.length} of {data.total}
        </p>
      )}
    </div>
  );
}

// Bell in the top bar with the unread count. Clicking a notification switches to its workspace and opens its link.
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  // Pushed over Socket.IO while connected; polled only as a fallback when the socket is down.
  const live = useNotificationSocket();
  const { data: unread = 0 } = useGetUnreadCountQuery(undefined, {
    pollingInterval: live ? 0 : UNREAD_POLL_MS,
    skipPollingIfUnfocused: true,
  });

  // Close on a click outside, or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => wrapper.current && !wrapper.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleOpen = (n) => {
    setOpen(false);
    if (n.workspace) dispatch(selectWorkspace(n.workspace)); // it may be about another workspace
    if (n.link) navigate(n.link);
  };

  const badge = unread > 9 ? '9+' : String(unread);

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${iconButton} relative w-[34px]`}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <BellIcon size={16} />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-dash-teal px-1 text-[10px] font-bold text-dash-bg">
            {badge}
          </span>
        )}
      </button>

      {open && <NotificationPanel onOpen={handleOpen} />}
    </div>
  );
}
