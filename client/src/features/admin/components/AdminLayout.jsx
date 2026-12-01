import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ROUTES } from '../../../app/routes/routePaths';
import { selectCurrentUser } from '../../auth';
import { isPlatformAdmin } from '../utils';

const TABS = [
  { to: ROUTES.admin, label: 'Overview', end: true },
  { to: ROUTES.adminUsers, label: 'Users' },
  { to: ROUTES.adminWorkspaces, label: 'Workspaces' },
];

const tabClass = ({ isActive }) =>
  `inline-flex h-9 items-center rounded-xl px-4 text-sm font-medium transition-colors ${
    isActive ? 'bg-dash-teal/10 text-dash-text' : 'text-dash-muted hover:text-dash-text'
  }`;

// The platform admin area: only for platform admins (anyone else is sent to the dashboard; the server refuses
// them anyway). Tabs on top, the chosen page below.
export default function AdminLayout() {
  const user = useSelector(selectCurrentUser);
  if (!isPlatformAdmin(user)) return <Navigate to={ROUTES.dashboard} replace />;

  return (
    <div className="space-y-4">
      <nav aria-label="Admin sections" className="flex flex-wrap gap-1 rounded-2xl border border-dash-border bg-dash-card p-1 sm:w-fit">
        {TABS.map(({ to, label, end }) => (
          <NavLink key={to} to={to} end={end} className={tabClass}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
