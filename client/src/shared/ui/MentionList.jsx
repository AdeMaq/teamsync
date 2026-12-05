import { assetUrl } from '../utils/assetUrl';
import Avatar from './Avatar';

// The list of people under (or over) a text box while an "@" mention is being typed. `picker` comes from
// useMentionPicker; the parent must be `relative`, and `className` places the list.
export default function MentionList({ picker, className = 'top-full mt-1' }) {
  if (!picker.picking) return null;

  return (
    <ul
      role="listbox"
      aria-label="People to mention"
      className={`absolute left-0 z-10 w-64 overflow-hidden rounded-xl border border-dash-border bg-dash-card py-1 shadow-xl ${className}`}
    >
      {picker.suggestions.map((user, i) => (
        <li key={user._id} role="option" aria-selected={i === picker.active}>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()} // keep the focus in the text box
            onClick={() => picker.pick(user)}
            onMouseEnter={() => picker.setActive(i)}
            className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-dash-text ${
              i === picker.active ? 'bg-white/[0.06]' : ''
            }`}
          >
            <Avatar name={user.name} src={assetUrl(user.avatar)} size="xs" />
            <span className="truncate">{user.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
