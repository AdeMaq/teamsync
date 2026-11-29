import { useRef, useState } from 'react';
import ActionButton from '../../../shared/ui/ActionButton';
import Avatar from '../../../shared/ui/Avatar';
import { parseApiError } from '../../../shared/api/errors';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { mentionsInText } from '../utils';

export const MAX_COMMENT_LENGTH = 5000; // the server's limit
const MAX_SUGGESTIONS = 6;

// "@" followed by up to 30 non-space characters, right before the caret, at the start or after a space.
const MENTION_QUERY = /(^|\s)@([^\s@]{0,30})$/;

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
  const [picked, setPicked] = useState(initialMentions);
  const [query, setQuery] = useState(null); // the text after "@" while picking, or null
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  const trimmed = text.trim();
  const unchanged = trimmed === initialText.trim();

  const suggestions =
    query === null
      ? []
      : members
          .map((m) => m.user)
          .filter((u) => u?.name?.toLowerCase().includes(query.toLowerCase()))
          .slice(0, MAX_SUGGESTIONS);
  const picking = suggestions.length > 0;

  // Looks at the text before the caret to decide whether a mention is being typed.
  const updateQuery = (value, caret) => {
    const match = value.slice(0, caret).match(MENTION_QUERY);
    setQuery(match ? match[2] : null);
    setActive(0);
  };

  const pick = (user) => {
    const el = box.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${user.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setPicked((ids) => (ids.includes(user._id) ? ids : [...ids, user._id]));
    setQuery(null);
    // Put the caret right after the inserted name.
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onSubmit(trimmed, mentionsInText(trimmed, picked, members));
      if (!initialText) {
        setText(''); // a new comment clears the box; an edit is closed by the parent
        setPicked([]);
      }
      setError('');
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (picking) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive((i) => (i + step + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(suggestions[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation(); // closes the list, not the task dialog
        setQuery(null);
        return;
      }
    }
    // Ctrl/Cmd + Enter sends, like most chat and comment boxes.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <div className="relative">
        <textarea
          ref={box}
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={picking}
          autoFocus={autoFocus}
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          placeholder="Write a comment… Type @ to mention someone"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
            updateQuery(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => updateQuery(text, e.target.selectionStart)}
          onBlur={() => setTimeout(() => setQuery(null), 150)} // after a click on a suggestion has landed
          onKeyDown={handleKeyDown}
          className="w-full resize-y rounded-xl border border-dash-border bg-dash-inset px-3 py-2 text-sm text-dash-text outline-none transition-colors placeholder:text-dash-muted/60 focus:border-dash-teal/60"
        />

        {picking && (
          <ul
            role="listbox"
            aria-label="People to mention"
            className="absolute left-0 top-full z-10 mt-1 w-64 overflow-hidden rounded-xl border border-dash-border bg-dash-card py-1 shadow-xl"
          >
            {suggestions.map((user, i) => (
              <li key={user._id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()} // keep the focus in the text box
                  onClick={() => pick(user)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-dash-text ${
                    i === active ? 'bg-white/[0.06]' : ''
                  }`}
                >
                  <Avatar name={user.name} src={assetUrl(user.avatar)} size="xs" />
                  <span className="truncate">{user.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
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
