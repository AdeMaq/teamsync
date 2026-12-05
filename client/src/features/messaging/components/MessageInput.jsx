import { useEffect, useRef, useState } from 'react';
import ActionButton from '../../../shared/ui/ActionButton';
import MentionList from '../../../shared/ui/MentionList';
import { parseApiError } from '../../../shared/api/errors';
import { useMentionPicker } from '../../../shared/hooks/useMentionPicker';
import { MAX_MESSAGE_LENGTH } from '../utils';

const TYPING_EVERY_MS = 2000;

// The box for writing a message, and for editing one (`initialText`, `initialMentions`, `onCancel`).
// Enter sends, Shift+Enter starts a new line, "@" offers `members`. `onSubmit(content, mentions)` returns a
// promise. A new message leaves the box at once and comes back if sending fails.
export default function MessageInput({
  members,
  onSubmit,
  onTyping,
  onCancel,
  initialText = '',
  initialMentions = [],
  label,
  placeholder,
}) {
  const editing = Boolean(onCancel);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastTyping = useRef(0);
  const mentions = useMentionPicker({ text, setText, members, initialMentions });
  const trimmed = text.trim();
  const { inputRef } = mentions;

  // Editing starts with the cursor after the last character.
  useEffect(() => {
    const el = inputRef.current;
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [inputRef]);

  const submit = async (e) => {
    e.preventDefault();
    if (!trimmed || busy) return;
    const mentionIds = mentions.mentionsFor(trimmed);
    setError('');

    if (editing) {
      if (trimmed === initialText.trim()) return onCancel();
      setBusy(true);
    } else {
      setText('');
      lastTyping.current = 0;
      inputRef.current?.focus(); // after the Send button, carry on typing
    }

    try {
      await onSubmit(trimmed, mentionIds);
      if (!editing) mentions.reset();
    } catch (err) {
      setError(parseApiError(err).message);
      if (!editing) setText((current) => current || trimmed); // not lost, unless something new was typed
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return; // Enter is confirming an input-method suggestion
    if (mentions.handleKeyDown(e)) return;
    if (e.key === 'Enter' && !e.shiftKey) submit(e);
    if (e.key === 'Escape' && editing) onCancel();
  };

  const handleChange = (e) => {
    const { value, selectionStart } = e.target;
    setText(value);
    setError('');
    mentions.track(value, selectionStart);
    if (onTyping && value.trim() && Date.now() - lastTyping.current > TYPING_EVERY_MS) {
      lastTyping.current = Date.now();
      onTyping();
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="flex items-end gap-2">
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={mentions.inputRef}
            aria-label={label}
            aria-autocomplete="list"
            aria-expanded={mentions.picking}
            autoFocus
            rows={editing ? 2 : 1}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={placeholder}
            value={text}
            onChange={handleChange}
            onClick={(e) => mentions.track(text, e.target.selectionStart)}
            onBlur={() => setTimeout(mentions.close, 150)} // after a click on a suggestion has landed
            onKeyDown={handleKeyDown}
            className="block max-h-40 min-h-9 w-full resize-none rounded-xl border border-dash-border bg-dash-inset px-3 py-2 text-sm text-dash-text outline-none transition-colors [field-sizing:content] placeholder:text-dash-muted/60 focus:border-dash-teal/60"
          />
          <MentionList picker={mentions} className="bottom-full mb-1" />
        </div>

        <ActionButton type="submit" variant="primary" loading={busy} disabled={!trimmed}>
          {editing ? 'Save' : 'Send'}
        </ActionButton>
        {editing && (
          <ActionButton disabled={busy} onClick={onCancel}>
            Cancel
          </ActionButton>
        )}
      </div>

      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      {text.length > MAX_MESSAGE_LENGTH * 0.9 && (
        <p className="mt-1 text-right text-xs text-dash-muted">
          {text.length} / {MAX_MESSAGE_LENGTH}
        </p>
      )}
    </form>
  );
}
