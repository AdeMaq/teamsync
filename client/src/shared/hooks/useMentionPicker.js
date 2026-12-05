import { useRef, useState } from 'react';
import { mentionsInText } from '../utils/mentions';

const MAX_SUGGESTIONS = 6;

// "@" followed by up to 30 non-space characters, right before the caret, at the start or after a space.
const MENTION_QUERY = /(^|\s)@([^\s@]{0,30})$/;

// The "@" picker behind a text box (comments and chat). Typing "@" offers `members`; picking one inserts
// "@Name". The caller owns the text; give the returned `inputRef` to the textarea, call `track` on change and
// click, and let `handleKeyDown` see key presses first (it returns true when the open list used the key).
export function useMentionPicker({ text, setText, members, initialMentions = [] }) {
  const [picked, setPicked] = useState(initialMentions);
  const [query, setQuery] = useState(null); // the text after "@" while picking, or null
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  const suggestions =
    query === null
      ? []
      : members
          .map((m) => m.user)
          .filter((u) => u?.name?.toLowerCase().includes(query.toLowerCase()))
          .slice(0, MAX_SUGGESTIONS);
  const picking = suggestions.length > 0;

  // Looks at the text before the caret to decide whether a mention is being typed.
  const track = (value, caret) => {
    const match = value.slice(0, caret).match(MENTION_QUERY);
    setQuery(match ? match[2] : null);
    setActive(0);
  };

  const pick = (user) => {
    const el = inputRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${user.name} `);
    setText(before + text.slice(caret));
    setPicked((ids) => (ids.includes(user._id) ? ids : [...ids, user._id]));
    setQuery(null);
    // Put the caret right after the inserted name.
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };

  const close = () => setQuery(null);

  const handleKeyDown = (e) => {
    if (!picking) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(suggestions[active]);
      return true;
    }
    if (e.key === 'Escape') {
      e.stopPropagation(); // closes the list, not the dialog around it
      close();
      return true;
    }
    return false;
  };

  return {
    inputRef,
    suggestions,
    picking,
    active,
    setActive,
    pick,
    track,
    close,
    handleKeyDown,
    mentionsFor: (value) => mentionsInText(value, picked, members), // the ids to send with `value`
    reset: () => setPicked([]),
  };
}
