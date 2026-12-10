import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from '../../../shared/ui/Avatar';
import Spinner from '../../../shared/ui/Spinner';
import { SearchIcon } from '../../../shared/ui/icons';
import { parseApiError } from '../../../shared/api/errors';
import { useDebounce } from '../../../shared/hooks/useDebounce';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { useOpenDirectMutation } from '../../messaging';
import { COLUMNS } from '../../tasks';
import { useActiveWorkspace } from '../../workspaces';
import { MIN_QUERY_LENGTH, useSearchQuery } from '../api/searchApi';

const STATUS_LABELS = Object.fromEntries(COLUMNS.map((c) => [c.value, c.label]));
const iconButton =
  'flex h-9 w-9 items-center justify-center rounded-xl border border-dash-border bg-dash-card text-dash-muted ' +
  'transition-colors hover:border-[#2F3A5C] hover:text-dash-text';

// Everything found, as one list in the order it is shown (so the arrow keys can walk through it).
const toItems = (data) => [
  ...data.projects.map((p) => ({ kind: 'project', id: p._id, label: p.name, hint: p.status, color: p.color, to: `/projects/${p._id}` })),
  ...data.tasks.map((t) => ({
    kind: 'task',
    id: t._id,
    label: t.title,
    hint: `${STATUS_LABELS[t.status] ?? t.status} · ${t.project.name}`,
    to: `/projects/${t.project._id}?task=${t._id}`,
  })),
  ...data.people.map((p) => ({ kind: 'person', id: p._id, label: p.name, hint: 'Message', avatar: p.avatar })),
];

const SECTIONS = [
  { kind: 'project', title: 'Projects' },
  { kind: 'task', title: 'Tasks' },
  { kind: 'person', title: 'People' },
];

const typingInField = (target) => /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable;

// The top bar's search: projects, tasks and people of the active workspace. Arrow keys and Enter pick a result,
// Escape closes, "/" focuses it from anywhere. Choosing a person opens a direct message with them.
// Below 768px it is an icon that opens the box over the top bar.
export default function SearchBox() {
  const { active: workspace } = useActiveWorkspace();
  const navigate = useNavigate();
  const listId = useId();
  const wrapper = useRef(null);
  const input = useRef(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [expanded, setExpanded] = useState(false); // phones: the box is shown over the top bar
  const [cursor, setCursor] = useState(0);
  const [note, setNote] = useState('');
  const [openDirect] = useOpenDirectMutation();

  const trimmed = text.trim();
  const query = useDebounce(trimmed, 250);
  const ready = query.length >= MIN_QUERY_LENGTH && query === trimmed; // the text has settled
  const { currentData, isError } = useSearchQuery(
    { workspaceId: workspace?._id, q: query },
    { skip: !workspace || query.length < MIN_QUERY_LENGTH, refetchOnMountOrArgChange: true }
  );

  const items = currentData && ready ? toItems(currentData) : [];
  const showing = (focused || expanded) && trimmed.length > 0;

  const close = () => {
    setFocused(false);
    setExpanded(false);
    setText('');
    setNote('');
    input.current?.blur();
  };

  const choose = async (item) => {
    if (item.kind !== 'person') {
      navigate(item.to);
      return close();
    }
    try {
      const channel = await openDirect({ workspaceId: workspace._id, userId: item.id }).unwrap();
      navigate(`/messages?channel=${channel._id}`);
      close();
    } catch (err) {
      setNote(parseApiError(err).message);
    }
  };

  // "/" focuses the box from anywhere (not while typing somewhere else).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || typingInField(e.target)) return;
      e.preventDefault();
      setExpanded(true);
      input.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (expanded) input.current?.focus(); // after the phone layout has shown the box
  }, [expanded]);

  // Close on a click outside.
  useEffect(() => {
    if (!showing) return undefined;
    const onPointer = (e) => wrapper.current && !wrapper.current.contains(e.target) && setFocused(false);
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [showing]);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
      e.preventDefault();
      setCursor((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (e.key === 'Enter' && items[cursor]) {
      e.preventDefault();
      choose(items[cursor]);
    }
  };

  const status = () => {
    if (trimmed.length < MIN_QUERY_LENGTH) return `Type at least ${MIN_QUERY_LENGTH} characters`;
    if (isError) return 'Search failed. Try again.';
    if (!ready || !currentData) return <Spinner className="!py-1" />;
    return items.length === 0 ? `No matches for “${query}”` : null;
  };
  const message = showing ? status() : null;

  return (
    <>
      <button type="button" className={`${iconButton} md:hidden`} aria-label="Search" onClick={() => setExpanded(true)}>
        <SearchIcon size={16} />
      </button>

      <div
        ref={wrapper}
        role="search"
        className={`relative ${
          expanded
            ? 'max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-40 max-md:flex max-md:items-center max-md:gap-2 max-md:border-b max-md:border-dash-border max-md:bg-dash-bg max-md:p-3'
            : 'max-md:hidden'
        }`}
      >
        <label className="relative block max-md:flex-1">
          <span className="sr-only">Search projects, tasks and people</span>
          <SearchIcon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-dash-muted" />
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-expanded={showing}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showing && items[cursor] ? `${listId}-${cursor}` : undefined}
            autoComplete="off"
            placeholder="Search projects, tasks, people…"
            value={text}
            maxLength={100}
            onChange={(e) => {
              setText(e.target.value);
              setCursor(0);
              setNote('');
            }}
            onFocus={() => setFocused(true)}
            onKeyDown={handleKeyDown}
            className="h-9 w-full rounded-xl border border-dash-border bg-dash-card pl-9 pr-3 text-sm text-dash-text outline-none
              transition-[width,border-color] placeholder:text-dash-muted focus:border-dash-teal/60 md:w-[190px] md:focus:w-72"
          />
        </label>
        {expanded && (
          <button type="button" onClick={close} className="text-sm text-dash-muted hover:text-dash-text md:hidden">
            Cancel
          </button>
        )}

        {showing && (
          <div className="z-30 overflow-hidden rounded-2xl border border-dash-border bg-dash-card shadow-xl max-md:fixed max-md:inset-x-3 max-md:top-16 md:absolute md:right-0 md:top-11 md:w-96">
            {message && <div className="px-4 py-3 text-center text-sm text-dash-muted">{message}</div>}

            {items.length > 0 && (
              <ul id={listId} role="listbox" aria-label="Search results" className="max-h-[min(420px,70vh)] overflow-y-auto py-1">
                {SECTIONS.map(({ kind, title }) => {
                  const rows = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind === kind);
                  if (rows.length === 0) return null;
                  return (
                    <li key={kind} role="presentation">
                      <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-dash-muted">{title}</p>
                      <ul role="presentation">
                        {rows.map(({ item, index }) => (
                          <li key={item.id} id={`${listId}-${index}`} role="option" aria-selected={index === cursor}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()} // keep the focus in the box
                              onMouseEnter={() => setCursor(index)}
                              onClick={() => choose(item)}
                              className={`flex w-full items-center gap-3 px-4 py-2 text-left ${index === cursor ? 'bg-white/[0.06]' : ''}`}
                            >
                              {item.kind === 'project' && (
                                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                              )}
                              {item.kind === 'person' && <Avatar name={item.label} src={assetUrl(item.avatar)} size="xs" />}
                              <span className="min-w-0 flex-1 truncate text-sm text-dash-text">{item.label}</span>
                              <span className="shrink-0 text-xs capitalize text-dash-muted">{item.hint}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
            {note && <p className="border-t border-dash-border px-4 py-2 text-xs text-red-400">{note}</p>}
          </div>
        )}
      </div>
    </>
  );
}
