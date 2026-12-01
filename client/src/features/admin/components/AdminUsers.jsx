import { useState } from 'react';
import { useSelector } from 'react-redux';
import ActionButton from '../../../shared/ui/ActionButton';
import Avatar from '../../../shared/ui/Avatar';
import Card from '../../../shared/ui/Card';
import SelectField from '../../../shared/ui/SelectField';
import Spinner from '../../../shared/ui/Spinner';
import TextField from '../../../shared/ui/TextField';
import { parseApiError } from '../../../shared/api/errors';
import { useDebounce } from '../../../shared/hooks/useDebounce';
import { assetUrl } from '../../../shared/utils/assetUrl';
import { formatDate, formatRelative } from '../../../shared/utils/formatDate';
import { selectCurrentUser } from '../../auth';
import {
  useDeleteUserAsAdminMutation,
  useListAdminUsersQuery,
  useReactivateUserMutation,
  useSuspendUserMutation,
} from '../api/adminApi';
import { PAGE_SIZE } from '../utils';
import Pager from './Pager';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];
const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'user', label: 'Users' },
  { value: 'admin', label: 'Platform admins' },
];
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'lastActive', label: 'Recently active' },
];

const badge = 'inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium';

// One account with its actions. The server refuses actions on yourself and on other platform admins;
// the buttons are hidden for them to match.
function UserRow({ user, isSelf }) {
  const [confirm, setConfirm] = useState(null); // 'suspend' | 'delete'
  const [error, setError] = useState('');
  const [suspend, { isLoading: suspending }] = useSuspendUserMutation();
  const [reactivate, { isLoading: reactivating }] = useReactivateUserMutation();
  const [remove, { isLoading: deleting }] = useDeleteUserAsAdminMutation();

  const busy = suspending || reactivating || deleting;
  const suspended = user.status === 'suspended';
  const protectedAccount = isSelf || user.platformRole === 'admin';

  const run = async (action) => {
    setError('');
    try {
      await action(user._id).unwrap();
      setConfirm(null);
    } catch (err) {
      setError(parseApiError(err).message);
    }
  };

  return (
    <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={user.name} src={assetUrl(user.avatar)} size="sm" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-dash-text">
            <span className="truncate">{user.name}</span>
            {isSelf && <span className={`${badge} bg-white/5 text-dash-muted`}>You</span>}
            {user.platformRole === 'admin' && <span className={`${badge} bg-dash-teal/10 text-dash-teal`}>Admin</span>}
            {suspended && <span className={`${badge} bg-amber-400/10 text-amber-300`}>Suspended</span>}
          </p>
          <p className="truncate text-xs text-dash-muted">{user.email}</p>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-4 text-xs lg:w-[340px] lg:shrink-0">
        <div>
          <dt className="text-dash-muted">Workspaces</dt>
          <dd className="mt-0.5 text-dash-text">{user.workspaceCount}</dd>
        </div>
        <div>
          <dt className="text-dash-muted">Joined</dt>
          <dd className="mt-0.5 text-dash-text">{formatDate(user.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-dash-muted">Last active</dt>
          <dd className="mt-0.5 text-dash-text">{user.lastActiveAt ? formatRelative(user.lastActiveAt) : 'Never'}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2 lg:w-[250px] lg:shrink-0 lg:justify-end">
        {protectedAccount ? (
          <span className="text-xs text-dash-muted">{isSelf ? 'Your account' : 'Protected (admin)'}</span>
        ) : confirm === 'delete' ? (
          <>
            <ActionButton variant="danger" loading={deleting} onClick={() => run(remove)}>
              Delete forever
            </ActionButton>
            <ActionButton disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </ActionButton>
          </>
        ) : confirm === 'suspend' ? (
          <>
            <ActionButton variant="danger" loading={suspending} onClick={() => run(suspend)}>
              Yes, suspend
            </ActionButton>
            <ActionButton disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </ActionButton>
          </>
        ) : (
          <>
            {suspended ? (
              <ActionButton loading={reactivating} onClick={() => run(reactivate)}>
                Reactivate
              </ActionButton>
            ) : (
              <ActionButton disabled={busy} onClick={() => setConfirm('suspend')}>
                Suspend
              </ActionButton>
            )}
            <ActionButton variant="danger" disabled={busy} onClick={() => setConfirm('delete')}>
              Delete
            </ActionButton>
          </>
        )}
      </div>

      {confirm === 'suspend' && (
        <p className="text-xs text-dash-muted lg:hidden">They are signed out everywhere and cannot log in until reactivated.</p>
      )}
      {confirm === 'delete' && (
        <p className="text-xs text-red-300 lg:hidden">
          Deletes the account. Workspaces they own pass to their most senior member, or are deleted if nobody else is in them.
        </p>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </li>
  );
}

// Every account on the platform: search, filter, sort, page, and suspend / reactivate / delete.
export default function AdminUsers() {
  const me = useSelector(selectCurrentUser);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', role: '', sort: 'newest' });
  const [page, setPage] = useState(1);
  const q = useDebounce(search.trim());

  const params = {
    page,
    limit: PAGE_SIZE,
    sort: filters.sort,
    ...(q && { q }),
    ...(filters.status && { status: filters.status }),
    ...(filters.role && { role: filters.role }),
  };
  const { data, isLoading, isFetching, isError, refetch } = useListAdminUsersQuery(params);

  // Any change to what is shown starts again at page 1.
  const setFilter = (name) => (e) => {
    setFilters((f) => ({ ...f, [name]: e.target.value }));
    setPage(1);
  };

  const users = data?.users ?? [];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <TextField
          label="Search"
          type="search"
          placeholder="Name or email"
          className="w-full sm:w-64"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <SelectField label="Status" className="w-full sm:w-40" value={filters.status} onChange={setFilter('status')} options={STATUS_OPTIONS} />
        <SelectField label="Role" className="w-full sm:w-44" value={filters.role} onChange={setFilter('role')} options={ROLE_OPTIONS} />
        <SelectField label="Sort by" className="w-full sm:w-44" value={filters.sort} onChange={setFilter('sort')} options={SORT_OPTIONS} />
      </Card>

      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <Card className="p-5">
          <p className="text-sm text-dash-muted">
            Could not load users.{' '}
            <button type="button" onClick={refetch} className="text-dash-teal hover:underline">
              Try again
            </button>
          </p>
        </Card>
      ) : users.length === 0 ? (
        <Card className="p-8 text-center text-sm text-dash-muted">No users match.</Card>
      ) : (
        <>
          <Card className={isFetching ? 'opacity-70 transition-opacity' : ''}>
            <ul className="divide-y divide-dash-border" aria-busy={isFetching}>
              {users.map((user) => (
                <UserRow key={user._id} user={user} isSelf={user._id === me?._id} />
              ))}
            </ul>
          </Card>
          <Pager page={page} total={data.total} pageSize={PAGE_SIZE} noun="users" onPage={setPage} />
        </>
      )}
    </div>
  );
}
