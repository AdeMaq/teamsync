import ActionButton from '../../../shared/ui/ActionButton';
import Card from '../../../shared/ui/Card';
import Spinner from '../../../shared/ui/Spinner';
import { CheckCircleIcon, FolderIcon, GridIcon, UsersIcon } from '../../../shared/ui/icons';
import { ActivityChart, StatsCard, toWeeks } from '../../dashboard';
import { useGetAdminStatsQuery } from '../api/adminApi';
import { PLANS } from '../utils';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Breakdown({ title, rows }) {
  return (
    <Card className="p-5">
      <h2 className="font-display text-lg font-semibold text-dash-text">{title}</h2>
      <dl className="mt-4 space-y-3">
        {rows.map(({ label, value, tone }) => (
          <div key={label} className="flex items-center justify-between gap-3 text-sm">
            <dt className="text-dash-muted">{label}</dt>
            <dd className={`font-semibold ${tone ?? 'text-dash-text'}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

// Platform-wide numbers: people, workspaces, projects, tasks and sign-ups.
export default function AdminOverview() {
  const { data, isLoading, isError, refetch } = useGetAdminStatsQuery(undefined, { refetchOnMountOrArgChange: true });

  if (isLoading) return <Spinner />;
  if (isError || !data) {
    return (
      <Card className="max-w-2xl p-5">
        <h2 className="font-display text-lg font-semibold text-dash-text">Could not load the platform numbers</h2>
        <p className="mt-1 text-sm text-dash-muted">Check your connection and try again.</p>
        <ActionButton className="mt-4" onClick={refetch}>
          Try again
        </ActionButton>
      </Card>
    );
  }

  const { users, workspaces, projects, tasks, signupsPerWeek } = data;

  const stats = [
    { label: 'Users', icon: UsersIcon, value: String(users.total), caption: `${users.newLast7Days} new in the last 7 days` },
    { label: 'Active (7d)', icon: CheckCircleIcon, value: String(users.activeLast7Days), caption: 'Logged in or used the app' },
    { label: 'Workspaces', icon: GridIcon, value: String(workspaces.total), caption: `${workspaces.byPlan.pro + workspaces.byPlan.enterprise} on a paid plan` },
    { label: 'Projects', icon: FolderIcon, value: String(projects.total), caption: `${plural(tasks.open, 'open task')} · ${tasks.done} done` },
  ];

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Platform numbers">
        {stats.map((stat) => (
          <StatsCard key={stat.label} {...stat} />
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="grid md:col-span-2">
          <ActivityChart
            data={toWeeks(signupsPerWeek)}
            title="Sign-ups"
            subtitle="New accounts per week (week starting)"
            emptyText="No new accounts in the last 8 weeks"
          />
        </div>
        <div className="grid gap-4">
          <Breakdown
            title="Accounts"
            rows={[
              { label: 'Active', value: users.active },
              { label: 'Suspended', value: users.suspended, tone: users.suspended ? 'text-amber-300' : undefined },
              { label: 'Platform admins', value: users.admins },
              { label: 'New in the last 30 days', value: users.newLast30Days },
            ]}
          />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Breakdown
          title="Workspaces by plan"
          rows={PLANS.map(({ value, label }) => ({ label, value: workspaces.byPlan[value] ?? 0 }))}
        />
        <Breakdown
          title="Member limits"
          rows={[
            { label: 'At or over the limit', value: workspaces.atLimit, tone: workspaces.atLimit ? 'text-red-300' : undefined },
            { label: 'Within 80% of the limit', value: workspaces.nearLimit, tone: workspaces.nearLimit ? 'text-amber-300' : undefined },
            { label: 'With room to grow', value: Math.max(0, workspaces.total - workspaces.atLimit - workspaces.nearLimit) },
          ]}
        />
      </section>
    </div>
  );
}
