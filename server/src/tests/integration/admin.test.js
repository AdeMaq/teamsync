import User from '../../modules/users/users.model.js';
import Workspace from '../../modules/workspaces/workspaces.model.js';
import RefreshToken from '../../modules/auth/refreshToken.model.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../db.js';
import { BASE, addMember, authed, createProject, createWorkspace, http, login, registerUser } from '../helpers.js';

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(closeTestDb);

const ADMIN = `${BASE}/admin`;
const get = (token, path) => http().get(`${ADMIN}${path}`).set(authed(token));
const post = (token, path) => http().post(`${ADMIN}${path}`).set(authed(token));
const del = (token, path) => http().delete(`${ADMIN}${path}`).set(authed(token));
const changePlan = (token, id, plan) => http().patch(`${ADMIN}/workspaces/${id}/plan`).set(authed(token)).send({ plan });

// A registered account with the platform admin role (granted the way the command-line script does).
async function makeAdmin(overrides = {}) {
  const account = await registerUser({ name: 'Platform Admin', ...overrides });
  await User.updateOne({ _id: account.user._id }, { platformRole: 'admin' });
  return account;
}

describe('access to /admin', () => {
  it('is hidden (404) from regular users, and needs a login', async () => {
    const { token } = await registerUser();

    for (const path of ['/stats', '/users', '/workspaces']) {
      expect((await get(token, path)).status).toBe(404);
      expect((await http().get(`${ADMIN}${path}`)).status).toBe(401);
    }
  });

  it('opens for platform admins, and closes at once when the role is taken away', async () => {
    const admin = await makeAdmin();
    expect((await get(admin.token, '/stats')).status).toBe(200);

    await User.updateOne({ _id: admin.user._id }, { platformRole: 'user' });
    expect((await get(admin.token, '/stats')).status).toBe(404); // same token, role read from the database
  });

  it('cannot be reached by setting the role at sign-up', async () => {
    const res = await http()
      .post(`${BASE}/auth/register`)
      .send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'password123', platformRole: 'admin' });

    expect(res.status).toBe(201);
    expect((await User.findById(res.body.data.user._id)).platformRole).toBe('user');
    expect((await get(res.body.data.accessToken, '/stats')).status).toBe(404);
  });
});

describe('GET /admin/stats', () => {
  it('counts users, workspaces by plan, projects and tasks across the whole platform', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const workspace = await createWorkspace(owner.token);
    const other = await createWorkspace(owner.token, { name: 'Second' });
    await Workspace.updateOne({ _id: other._id }, { plan: 'pro' });
    const project = await createProject(owner.token, workspace._id);
    await http().post(`${BASE}/projects/${project._id}/tasks`).set(authed(owner.token)).send({ title: 'Open' });
    const done = await http().post(`${BASE}/projects/${project._id}/tasks`).set(authed(owner.token)).send({ title: 'Done', status: 'done' });
    expect(done.status).toBe(201);
    const suspended = await registerUser();
    await User.updateOne({ _id: suspended.user._id }, { status: 'suspended' });

    const { body } = await get(admin.token, '/stats');

    expect(body.data.users).toMatchObject({ total: 3, active: 2, suspended: 1, admins: 1, newLast7Days: 3, newLast30Days: 3 });
    expect(body.data.workspaces).toMatchObject({ total: 2, byPlan: { free: 1, pro: 1, enterprise: 0 } });
    expect(body.data.projects).toEqual({ total: 1 });
    expect(body.data.tasks).toEqual({ total: 2, done: 1, open: 1 });
    expect(body.data.signupsPerWeek).toHaveLength(8);
    expect(body.data.signupsPerWeek.at(-1).value).toBe(3);
  });

  it('counts workspaces at and near their member limit', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const full = await createWorkspace(owner.token, { name: 'Full' });
    const near = await createWorkspace(owner.token, { name: 'Near' });
    await createWorkspace(owner.token, { name: 'Roomy' });
    // free plan = 10 seats (members + pending invitations)
    const fakeMembers = (n) => Array.from({ length: n }, () => ({ user: owner.user._id, role: 'member' }));
    await Workspace.updateOne({ _id: full._id }, { $push: { members: { $each: fakeMembers(9) } } });
    await Workspace.updateOne({ _id: near._id }, { $push: { members: { $each: fakeMembers(7) } } });

    const { workspaces } = (await get(admin.token, '/stats')).body.data;

    expect(workspaces).toMatchObject({ total: 3, atLimit: 1, nearLimit: 1 });
  });

  it('counts people active in the last 7 days (login or session refresh)', async () => {
    const admin = await makeAdmin();
    const recent = await registerUser();
    await login(recent.creds.email, recent.creds.password);
    const idle = await registerUser();
    await User.updateOne({ _id: idle.user._id }, { lastActiveAt: new Date(Date.now() - 30 * 86400000) });

    const { users } = (await get(admin.token, '/stats')).body.data;

    expect(users.activeLast7Days).toBe(1);
  });
});

describe('GET /admin/users', () => {
  it('lists users with their workspace count and activity, newest first', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser({ name: 'Olivia' });
    const workspace = await createWorkspace(owner.token);
    await createWorkspace(owner.token, { name: 'Second' });
    const member = await addMember(workspace._id, owner.token);

    const { body } = await get(admin.token, '/users');

    expect(body.data.total).toBe(3);
    expect(body.data.users.map((u) => u._id)).toEqual([member.user._id, owner.user._id, admin.user._id]);
    const olivia = body.data.users.find((u) => u._id === owner.user._id);
    expect(olivia).toMatchObject({ name: 'Olivia', status: 'active', platformRole: 'user', workspaceCount: 2 });
    expect(olivia).toHaveProperty('lastActiveAt');
    expect(olivia).not.toHaveProperty('passwordHash');
  });

  it('searches by name or email, and filters by status and role', async () => {
    const admin = await makeAdmin();
    await registerUser({ name: 'Zed Zebra' });
    const banned = await registerUser({ name: 'Bob', email: 'bob.banned@example.com' });
    await User.updateOne({ _id: banned.user._id }, { status: 'suspended' });

    const names = async (query) => (await get(admin.token, `/users${query}`)).body.data.users.map((u) => u.name);

    expect(await names('?q=zebra')).toEqual(['Zed Zebra']);
    expect(await names('?q=BANNED@')).toEqual(['Bob']);
    expect(await names('?status=suspended')).toEqual(['Bob']);
    expect(await names('?role=admin')).toEqual(['Platform Admin']);
    expect(await names('?q=a.*')).toEqual([]); // the search is plain text, not a pattern
  });

  it('pages and sorts, and validates the query', async () => {
    const admin = await makeAdmin();
    await registerUser({ name: 'Charlie' });
    await registerUser({ name: 'Bea' });

    const byName = (await get(admin.token, '/users?sort=name&limit=2&page=1')).body.data;
    expect(byName.users.map((u) => u.name)).toEqual(['Bea', 'Charlie']);
    expect(byName).toMatchObject({ total: 3, page: 1, limit: 2 });

    expect((await get(admin.token, '/users?limit=500')).status).toBe(400);
    expect((await get(admin.token, '/users?sort=salary')).status).toBe(400);
  });
});

describe('suspending, reactivating and deleting users', () => {
  it('suspends: the person cannot log in or refresh, and their sessions end', async () => {
    const admin = await makeAdmin();
    const target = await registerUser();
    expect(await RefreshToken.countDocuments({ user: target.user._id })).toBe(1);

    const res = await post(admin.token, `/users/${target.user._id}/suspend`);

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ _id: target.user._id, status: 'suspended' });
    expect(await RefreshToken.countDocuments({ user: target.user._id })).toBe(0);
    const again = await login(target.creds.email, target.creds.password);
    expect(again.status).toBe(403);
    expect(again.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect((await http().post(`${BASE}/auth/refresh`).set('Cookie', target.cookie)).status).toBe(401);
  });

  it('reactivates: the person can log in again', async () => {
    const admin = await makeAdmin();
    const target = await registerUser();
    await post(admin.token, `/users/${target.user._id}/suspend`);

    const res = await post(admin.token, `/users/${target.user._id}/reactivate`);

    expect(res.body.data.user.status).toBe('active');
    expect((await login(target.creds.email, target.creds.password)).status).toBe(200);
  });

  it('deletes an account the same way self-deletion does: owned workspaces pass to the next member', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const workspace = await createWorkspace(owner.token);
    const next = await addMember(workspace._id, owner.token, 'admin');

    expect((await del(admin.token, `/users/${owner.user._id}`)).status).toBe(200);

    expect(await User.findById(owner.user._id)).toBeNull();
    expect(String((await Workspace.findById(workspace._id)).owner)).toBe(next.user._id);
  });

  it('refuses to act on yourself or on another platform admin', async () => {
    const admin = await makeAdmin();
    const otherAdmin = await makeAdmin({ name: 'Other Admin' });

    for (const id of [admin.user._id, otherAdmin.user._id]) {
      expect((await post(admin.token, `/users/${id}/suspend`)).status).toBe(403);
      expect((await post(admin.token, `/users/${id}/reactivate`)).status).toBe(403);
      expect((await del(admin.token, `/users/${id}`)).status).toBe(403);
    }
    expect(await User.countDocuments({ platformRole: 'admin', status: 'active' })).toBe(2);
  });

  it('answers 404 for an unknown user and 400 for a malformed id', async () => {
    const admin = await makeAdmin();

    expect((await post(admin.token, '/users/0123456789abcdef01234567/suspend')).status).toBe(404);
    expect((await del(admin.token, '/users/nope')).status).toBe(400);
  });

  it('stops a suspended admin from using the admin area', async () => {
    const admin = await makeAdmin();
    await User.updateOne({ _id: admin.user._id }, { status: 'suspended' });

    expect((await get(admin.token, '/stats')).status).toBe(404);
  });
});

describe('workspaces and plans', () => {
  it('lists workspaces with plan, seats, limit, owner, searchable and filterable', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser({ name: 'Olivia' });
    const workspace = await createWorkspace(owner.token, { name: 'Northwind' });
    await addMember(workspace._id, owner.token);
    const other = await createWorkspace(owner.token, { name: 'Acme' });
    await Workspace.updateOne({ _id: other._id }, { plan: 'enterprise' });

    const all = (await get(admin.token, '/workspaces?sort=name')).body.data;
    expect(all.workspaces.map((w) => w.name)).toEqual(['Acme', 'Northwind']);
    expect(all.workspaces[1]).toMatchObject({
      plan: 'free',
      memberCount: 2,
      pendingInvites: 0,
      memberLimit: 10,
      overLimit: false,
      owner: { _id: owner.user._id, name: 'Olivia' },
    });
    expect(all.workspaces[0].memberLimit).toBeNull(); // enterprise: unlimited

    const names = async (q) => (await get(admin.token, `/workspaces${q}`)).body.data.workspaces.map((w) => w.name);
    expect(await names('?q=north')).toEqual(['Northwind']);
    expect(await names('?plan=enterprise')).toEqual(['Acme']);
    expect((await get(admin.token, '/workspaces?plan=gold')).status).toBe(400);
  });

  it('changes the plan, which changes the member limit', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const workspace = await createWorkspace(owner.token);

    const res = await changePlan(admin.token, workspace._id, 'pro');

    expect(res.status).toBe(200);
    expect(res.body.data.workspace).toMatchObject({ _id: workspace._id, plan: 'pro', memberLimit: 100 });
    expect((await Workspace.findById(workspace._id)).plan).toBe('pro');
  });

  it('can move a workspace to a smaller plan than its size: members stay, it shows as over the limit', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const workspace = await createWorkspace(owner.token);
    await Workspace.updateOne(
      { _id: workspace._id },
      { plan: 'pro', $push: { members: { $each: Array.from({ length: 11 }, () => ({ user: owner.user._id, role: 'member' })) } } }
    );

    const res = await changePlan(admin.token, workspace._id, 'free');

    expect(res.body.data.workspace).toMatchObject({ plan: 'free', memberCount: 12, overLimit: true });
  });

  it('validates the plan and the workspace', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const workspace = await createWorkspace(owner.token);

    expect((await changePlan(admin.token, workspace._id, 'gold')).status).toBe(400);
    expect((await changePlan(admin.token, '0123456789abcdef01234567', 'pro')).status).toBe(404);
    expect((await changePlan(owner.token, workspace._id, 'enterprise')).status).toBe(404); // not an admin
  });
});
