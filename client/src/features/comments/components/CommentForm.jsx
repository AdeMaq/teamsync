import { useState } from 'react';
import ActionButton from '../../../shared/ui/ActionButton';
import MentionList from '../../../shared/ui/MentionList';
import { parseApiError } from '../../../shared/api/errors';
import { useMentionPicker } from '../../../shared/hooks/useMentionPicker';

export const MAX_COMMENT_LENGTH = 5000; // the server's limit

// One box for writing a comment: used for a new comment and for editing (`initialText`, `initialMentions`).
// Typing "@" offers the workspace's `members` ([{ user: { _id, name, avatar } }]); picking one inserts "@Name".
// `onSubmit(text, mentions)` returns a promise; `mentions` are the ids of picked people still named in the text.
// The form clears itself only when it succeeds.
export default function CommentForm({
  initialText = '',
  initialMentions = [],
  members = [],
  submitLabel,
  label,
  onSubmit,
  onCancel,
  autoFocus,
}) {
  const [text, setText] = useState(initialText);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mentions = useMentionPicker({ text, setText, members, initialMentions });

  const trimmed = text.trim();
  const unchanged = trimmed === initialText.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onSubmit(trimmed, mentions.mentionsFor(trimmed));
      if (!initialText) {
        setText(''); // a new comment clears the box; an edit is closed by the parent
        mentions.reset();
      }
      setError('');
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (mentions.handleKeyDown(e)) return;
    // Ctrl/Cmd + Enter sends, like most chat and comment boxes.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <div className="relative">
        <textarea
          ref={mentions.inputRef}
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={mentions.picking}
          autoFocus={autoFocus}
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          placeholder="Write a comment… Type @ to mention someone"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
            mentions.track(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => mentions.track(text, e.target.selectionStart)}
          onBlur={() => setTimeout(mentions.close, 150)} // after a click on a suggestion has landed
          onKeyDown={handleKeyDown}
          className="w-full resize-y rounded-xl border border-dash-border bg-dash-inset px-3 py-2 text-sm text-dash-text outline-none transition-colors placeholder:text-dash-muted/60 focus:border-dash-teal/60"
        />

        <MentionList picker={mentions} />
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center gap-2">
        <ActionButton type="submit" variant="primary" loading={busy} disabled={!trimmed || unchanged}>
          {submitLabel}
        </ActionButton>
        {onCancel && (
          <ActionButton disabled={busy} onClick={onCancel}>
            Cancel
          </ActionButton>
        )}
        {text.length > MAX_COMMENT_LENGTH * 0.9 && (
          <span className="ml-auto text-xs text-dash-muted">
            {text.length} / {MAX_COMMENT_LENGTH}
          </span>
        )}
      </div>
    </form>
  );
}
