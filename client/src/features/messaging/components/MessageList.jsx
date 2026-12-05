import { Fragment, useLayoutEffect, useRef } from 'react';
import Spinner from '../../../shared/ui/Spinner';
import { useLoadOlderMessagesMutation } from '../api/messageApi';
import { dayLabel, toRows } from '../utils';
import MessageItem from './MessageItem';

// "At the bottom" has this much slack, so a few pixels of scroll do not stop new messages from showing.
const BOTTOM_SLACK_PX = 80;

// The scrolling history. It stays at the newest message while you are there, holds your place when you have
// scrolled up, and keeps it when older messages are added above.
export default function MessageList({ channelId, messages, hasMore, me, role, members, mentionable }) {
  const box = useRef(null);
  const atBottom = useRef(true);
  const shown = useRef({ lastId: null });
  const beforeOlder = useRef(null); // scroll position while a page of older messages is loading
  const [loadOlder, { isLoading: loadingOlder, isError: olderFailed }] = useLoadOlderMessagesMutation();

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const last = messages.at(-1);
    const isNew = last && last._id !== shown.current.lastId;
    const saved = beforeOlder.current;

    if (saved && messages[0]?._id !== saved.firstId) {
      el.scrollTop = saved.top + (el.scrollHeight - saved.height);
      beforeOlder.current = null;
    } else if (atBottom.current || (isNew && last.senderId === me)) {
      el.scrollTop = el.scrollHeight;
    }
    shown.current.lastId = last?._id ?? null;
  }, [messages, me]);

  const handleOlder = () => {
    const el = box.current;
    beforeOlder.current = { firstId: messages[0]._id, top: el.scrollTop, height: el.scrollHeight };
    loadOlder({ channelId, before: messages[0]._id });
  };

  const handleScroll = () => {
    const el = box.current;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK_PX;
  };

  return (
    <div ref={box} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto px-3 py-3 [overflow-anchor:none]">
      {hasMore ? (
        <div className="text-center">
          {loadingOlder ? (
            <Spinner className="!py-1" />
          ) : (
            <button type="button" onClick={handleOlder} className="text-xs font-medium text-dash-teal hover:underline">
              {olderFailed ? 'Could not load. Try again' : 'Load older messages'}
            </button>
          )}
        </div>
      ) : (
        <p className="text-center text-xs text-dash-muted">
          {messages.length ? 'This is the start of the conversation.' : 'No messages yet. Say hello.'}
        </p>
      )}

      <ol aria-live="polite" aria-relevant="additions">
        {toRows(messages).map(({ message, newDay, grouped }) => (
          <Fragment key={message._id}>
            {newDay && (
              <li className="my-3 flex items-center gap-3 text-[11px] font-medium text-dash-muted" aria-hidden="true">
                <span className="h-px flex-1 bg-dash-border" />
                {dayLabel(message.createdAt)}
                <span className="h-px flex-1 bg-dash-border" />
              </li>
            )}
            <MessageItem
              message={message}
              grouped={grouped}
              me={me}
              role={role}
              members={members}
              mentionable={mentionable}
            />
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
