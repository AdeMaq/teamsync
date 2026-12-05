import { useState } from 'react';
import Avatar from '../../../shared/ui/Avatar';
import { parseApiError } from '../../../shared/api/errors';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { splitMentions } from '../../../shared/utils/mentions';
import { can } from '../../workspaces';
import { useDeleteMessageMutation, useEditMessageMutation } from '../api/messageApi';
import MessageInput from './MessageInput';

const timeFormatter = new Intl.DateTimeFormat('en', { timeStyle: 'short' });
const fullFormatter = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

const linkButton = 'text-xs text-dash-muted hover:text-dash-text disabled:opacity-50';

// One message. `grouped` messages continue the block above them, without the name and avatar again.
// Edit is offered to the author; Delete to the author and to admins. The server checks both again.
export default function MessageItem({ message, grouped, me, role, members, mentionable }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [editMessage] = useEditMessageMutation();
  const [deleteMessage, { isLoading: deleting }] = useDeleteMessageMutation();

  const { sender } = message; // null when that account was deleted
  const mine = message.senderId === me;
  const canEdit = !message.deleted && mine;
  const canDelete = !message.deleted && (mine || can(role, 'message:delete'));
  const sentAt = new Date(message.createdAt);

  const handleDelete = async () => {
    try {
      await deleteMessage({ id: message._id, channelId: message.channel }).unwrap();
    } catch (err) {
      setError(parseApiError(err).message);
      setConfirming(false);
    }
  };

  return (
    <li className={`group flex gap-3 rounded-lg px-2 py-0.5 hover:bg-white/[0.02] ${grouped ? '' : 'mt-3'}`}>
      <div className="w-8 shrink-0">
        {!grouped && <Avatar name={sender?.name ?? '?'} src={assetUrl(sender?.avatar)} size="sm" />}
      </div>

      <div className="min-w-0 flex-1">
        {!grouped && (
          <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-sm font-semibold text-dash-text">{sender?.name ?? 'Deleted user'}</span>
            <time dateTime={message.createdAt} title={fullFormatter.format(sentAt)} className="text-dash-muted">
              {timeFormatter.format(sentAt)}
            </time>
          </p>
        )}

        {editing ? (
          <div className="py-1">
            <MessageInput
              label="Edit message"
              initialText={message.content}
              initialMentions={message.mentions}
              members={mentionable}
              onCancel={() => setEditing(false)}
              onSubmit={async (content, mentions) => {
                await editMessage({ id: message._id, channelId: message.channel, content, mentions }).unwrap();
                setEditing(false);
              }}
            />
          </div>
        ) : message.deleted ? (
          <p className="text-sm italic text-dash-muted">This message was deleted</p>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm leading-5 text-dash-text" title={fullFormatter.format(sentAt)}>
            {splitMentions(message.content, message.mentions, members).map((part, i) =>
              part.mention ? (
                <span key={i} className="rounded bg-dash-teal/10 px-0.5 font-medium text-dash-teal">
                  {part.text}
                </span>
              ) : (
                <span key={i}>{part.text}</span>
              )
            )}
            {message.editedAt && <span className="ml-1 text-xs text-dash-muted">(edited)</span>}
          </p>
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>

      {/* Shown on hover or keyboard focus on wide screens; always there on touch-sized ones. */}
      {!editing && (canEdit || canDelete) && (
        <div
          className={`flex shrink-0 items-start gap-3 pt-0.5 focus-within:opacity-100 group-hover:opacity-100 ${
            confirming ? '' : 'lg:opacity-0'
          }`}
        >
          {confirming ? (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="text-xs font-medium text-red-300 hover:text-red-200 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Yes, delete'}
              </button>
              <button type="button" disabled={deleting} className={linkButton} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              {canEdit && (
                <button type="button" className={linkButton} onClick={() => setEditing(true)}>
                  Edit
                </button>
              )}
              {canDelete && (
                <button type="button" className={linkButton} onClick={() => setConfirming(true)}>
                  Delete
                </button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}
