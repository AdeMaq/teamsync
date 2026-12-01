import { useState } from 'react';
import Card from '../../../shared/ui/Card';
import SelectField from '../../../shared/ui/SelectField';
import Spinner from '../../../shared/ui/Spinner';
import TextField from '../../../shared/ui/TextField';
import { parseApiError } from '../../../shared/api/errors';
import { useDebounce } from '../../../shared/hooks/useDebounce';
import { formatDate } from '../../../shared/utils/formatDate';
import { WorkspaceLogo } from '../../workspaces';
import { useChangeWorkspacePlanMutation, useListAdminWorkspacesQuery } from '../api/adminApi';
import { PAGE_SIZE, PLANS } from '../utils';
import Pager from './Pager';

const PLAN_FILTER = [{ value: '', label: 'All plans' }, ...PLANS];
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'members', label: 'Most members' },
];

const badge = 'inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium';

// Seats = members + pending invitations, against the plan's limit (null = unlimited).
function Seats({ workspace: w }) {
  const seats = w.memberCount + w.pendingInvites;
  const full = w.memberLimit !== null && seats >= w.memberLimit;
  const near = w.memberLimit !== null && !full && seats >= w.memberLimit * 0.8;
  const tone = w.overLimit || full ? 'text-red-300' : near ? 'text-amber-300' : 'text-dash-text';

  return (
    <div>
      <dt className="text-dash-muted">Seats</dt>
      <dd className={`mt-0.5 ${tone}`}>
        {seats} / {w.memberLimit ?? '∞'}
        {w.pendingInvites > 0 && <span className="text-dash-muted"> ({w.pendingInvites} invited)</span>}
      </dd>
    </div>
  );
}

function WorkspaceRow({ workspace: w }) {
  const [changePlan, { isLoading }] = useChangeWorkspacePlanMutation();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const handlePlan = async (e) => {
    setError('');
    setSaved(false);
    try {
      await changePlan({ id: w._id, plan: e.target.value }).unwrap();
      setSaved(true);
    } catch (err) {
      setError(parseApiError(err).message);
    }
  };

  return (
    <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <WorkspaceLogo workspace={w} size="md" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-dash-text">
            <span className="truncate">{w.name}</span>
            {w.overLimit && <span className={`${badge} bg-red-500/10 text-red-300`}>Over limit</span>}
          </p>
          <p className="truncate text-xs text-dash-muted">
            {w.slug} · owner {w.owner ? `${w.owner.name} (${w.owner.email})` : 'none'}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-4 text-xs lg:w-[240px] lg:shrink-0">
        <Seats workspace={w} />
        <div>
          <dt className="text-dash-muted">Created</dt>
          <dd className="mt-0.5 text-dash-text">{formatDate(w.createdAt)}</dd>
        </div>
      </dl>

      <div className="lg:w-[200px] lg:shrink-0">
        <SelectField
          aria-label={`Plan for ${w.name}`}
          value={w.plan}
          onChange={handlePlan}
          disabled={isLoading}
          options={PLANS}
        />
        {saved && !isLoading && (
          <p className="mt-1 text-xs text-dash-teal" role="status">
            Plan changed.
          </p>
        )}
        {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      </div>
    </li>
  );
}

// Every workspace on the platform: search, filter by plan, see seats against the limit, change the plan.
export default function AdminWorkspaces() {
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const q = useDebounce(search.trim());

  const params = { page, limit: PAGE_SIZE, sort, ...(q && { q }), ...(plan && { plan }) };
  const { data, isLoading, isFetching, isError, refetch } = useListAdminWorkspacesQuery(params);

  const workspaces = data?.workspaces ?? [];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <TextField
          label="Search"
          type="search"
          placeholder="Name or slug"
          className="w-full sm:w-64"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <SelectField
          label="Plan"
          className="w-full sm:w-40"
          value={plan}
          onChange={(e) => {
            setPlan(e.target.value);
            setPage(1);
          }}
          options={PLAN_FILTER}
        />
        <SelectField
          label="Sort by"
          className="w-full sm:w-44"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          options={SORT_OPTIONS}
        />
      </Card>

      <p className="text-xs text-dash-muted">
        Moving a workspace to a smaller plan keeps everyone in it; it only stops new invitations until it is under the limit.
      </p>

      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <Card className="p-5">
          <p className="text-sm text-dash-muted">
            Could not load workspaces.{' '}
            <button type="button" onClick={refetch} className="text-dash-teal hover:underline">
              Try again
            </button>
          </p>
        </Card>
      ) : workspaces.length === 0 ? (
        <Card className="p-8 text-center text-sm text-dash-muted">No workspaces match.</Card>
      ) : (
        <>
          <Card className={isFetching ? 'opacity-70 transition-opacity' : ''}>
            <ul className="divide-y divide-dash-border" aria-busy={isFetching}>
              {workspaces.map((w) => (
                <WorkspaceRow key={w._id} workspace={w} />
              ))}
            </ul>
          </Card>
          <Pager page={page} total={data.total} pageSize={PAGE_SIZE} noun="workspaces" onPage={setPage} />
        </>
      )}
    </div>
  );
}
