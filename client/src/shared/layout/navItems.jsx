import { ROUTES } from '../../app/routes/routePaths';
import { ChatIcon, FolderIcon, GridIcon, SettingsIcon, ShieldIcon, UsersIcon } from '../ui/icons';

// The sidebar links, and the single source for the top bar title/subtitle.
// The Dashboard subtitle is a static sprint label until sprints exist in the backend.
export const NAV_ITEMS = [
  { to: ROUTES.dashboard, label: 'Dashboard', icon: GridIcon, subtitle: 'Sprint 14 · Aug 1 – Aug 14' },
  { to: ROUTES.projects, label: 'Projects', icon: FolderIcon, subtitle: 'Everything your team is building' },
  { to: ROUTES.messages, label: 'Messages', icon: ChatIcon, subtitle: 'Channels and direct conversations' },
  { to: ROUTES.team, label: 'Team', icon: UsersIcon, subtitle: 'Members and invitations' },
  { to: ROUTES.settings, label: 'Settings', icon: SettingsIcon, subtitle: 'Workspace details and danger zone' },
];

// Shown in the sidebar only to platform admins (the owners of TeamSync).
export const ADMIN_NAV_ITEM = {
  to: ROUTES.admin,
  label: 'Admin',
  icon: ShieldIcon,
  subtitle: 'Platform overview, users and plans',
};

// Pages that have a top bar title but are not in the sidebar list (reached from the user card).
const EXTRA_PAGES = [
  { to: ROUTES.profile, label: 'Profile', subtitle: 'Your photo, email and account' },
  { to: ROUTES.newWorkspace, label: 'New workspace', subtitle: 'Set up a space for your team' },
];

export const findNavItem = (pathname) =>
  [...NAV_ITEMS, ADMIN_NAV_ITEM, ...EXTRA_PAGES].find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
