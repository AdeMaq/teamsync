import { useLocation } from 'react-router-dom';
import { NotificationBell } from '../../features/notifications';
import { SearchBox } from '../../features/search';
import { MenuIcon } from '../ui/icons';
import { findNavItem } from './navItems';

const iconButton =
  'flex h-9 items-center justify-center rounded-xl border border-dash-border bg-dash-card text-dash-muted ' +
  'transition-colors hover:border-[#2F3A5C] hover:text-dash-text';

// App top bar: page title + subtitle on the left, search and notifications on the right.
export default function Navbar({ onMenuClick }) {
  const { pathname } = useLocation();
  const page = findNavItem(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-[84px] items-center justify-between gap-3 border-b border-dash-border bg-dash-bg/90 px-5 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={onMenuClick} className={`${iconButton} w-9 md:hidden`} aria-label="Open menu">
          <MenuIcon size={16} />
        </button>
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-bold text-dash-text">{page?.label ?? 'TeamSync'}</h1>
          <p className="mt-0.5 truncate text-sm text-dash-muted">{page?.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <SearchBox />

        <NotificationBell />
      </div>
    </header>
  );
}
