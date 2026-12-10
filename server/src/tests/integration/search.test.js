import { clearTestDb, closeTestDb, connectTestDb } from '../db.js';
import { BASE, addMember, authed, createProject, createWorkspace, http, registerUser } from '../helpers.js';

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(closeTestDb);

const search = (token, workspaceId, q) =>
  http().get(`${BASE}/workspaces/${workspaceId}/search`).query(q === undefined ? {} : { q }).set(authed(token));

async function makeTask(token, projectId, title) {
  const res = await http().post(`${BASE}/projects/${projectId}/tasks`).set(authed(token)).send({ title });
  if (res.status !== 201) throw new Error(`create task failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.task;
}

async function team() {
  const owner = await registerUser({ name: 'Olivia Owner' });
  const workspace = await createWorkspace(owner.token);
  const ana = await addMember(workspace._id, owner.token);
  const project = await createProject(owner.token, workspace._id, { name: 'Apollo Web App' });
  return { owner, ana, workspace, project };
}

describe('GET /workspaces/:workspaceId/search', () => {
  it('finds projects, tasks and people, whatever the letter case', async () => {
    const { owner, workspace, project } = await team();
    const ana = await addMember(workspace._id, owner.token); // a second member, easy to tell apart
    const task = await makeTask(owner.token, project._id, 'Design the Apollo landing page');

    const res = await search(owner.token, workspace._id, 'APOLLO');

    expect(res.status).toBe(200);
    expect(res.body.data.query).toBe('APOLLO');
    expect(res.body.data.projects).toMatchObject([{ _id: project._id, name: 'Apollo Web App' }]);
    expect(res.body.data.tasks).toMatchObject([
      { _id: task._id, title: 'Design the Apollo landing page', status: 'todo', project: { _id: project._id, name: 'Apollo Web App' } },
    ]);
    expect(res.body.data.people).toEqual([]);

    const people = (await search(owner.token, workspace._id, ana.user.name.slice(0, 4).toLowerCase())).body.data.people;
    expect(people.map((p) => p._id)).toContain(ana.user._id);
    expect(people[0]).toEqual({ _id: expect.any(String), name: expect.any(String), avatar: expect.any(String) }); // no email
  });

  it('never lists the person searching, and puts names that start with the text first', async () => {
    const { owner, workspace } = await team();
    const ben = await addMember(workspace._id, owner.token);
    await http().patch(`${BASE}/users/me`).set(authed(ben.token)).send({ name: 'Zed Olivia' });

    const res = await search(owner.token, workspace._id, 'oliv');

    expect(res.body.data.people.map((p) => p.name)).toEqual(['Zed Olivia']); // Olivia Owner is the caller
  });

  it('treats the text literally, not as a pattern', async () => {
    const { owner, workspace, project } = await team();
    await makeTask(owner.token, project._id, 'abc');
    await makeTask(owner.token, project._id, 'a.c (draft) [v2]');

    expect((await search(owner.token, workspace._id, 'a.c')).body.data.tasks.map((t) => t.title)).toEqual(['a.c (draft) [v2]']);
    expect((await search(owner.token, workspace._id, '(draft')).body.data.tasks).toHaveLength(1);
    expect((await search(owner.token, workspace._id, '[v2]')).status).toBe(200);
    expect((await search(owner.token, workspace._id, '.*')).body.data.tasks).toHaveLength(0);
  });

  it('shows only the most recent matches, a few per kind', async () => {
    const { owner, workspace, project } = await team();
    for (let i = 1; i <= 8; i += 1) await makeTask(owner.token, project._id, `Report ${i}`);

    const { tasks } = (await search(owner.token, workspace._id, 'report')).body.data;

    expect(tasks).toHaveLength(6);
    expect(tasks[0].title).toBe('Report 8');
  });

  it('stays inside the workspace', async () => {
    const { owner, workspace } = await team();
    const other = await registerUser({ name: 'Apollo Fan' });
    const otherWorkspace = await createWorkspace(other.token, { name: 'Other Co' });
    const otherProject = await createProject(other.token, otherWorkspace._id, { name: 'Apollo Secret' });
    await makeTask(other.token, otherProject._id, 'Apollo secret plan');

    const res = await search(owner.token, workspace._id, 'apollo');

    expect(res.body.data.projects.map((p) => p.name)).toEqual(['Apollo Web App']);
    expect(res.body.data.tasks).toEqual([]);
    expect(res.body.data.people).toEqual([]);
  });

  it('is only for members of the workspace, and needs a sign-in', async () => {
    const { workspace } = await team();
    const stranger = await registerUser();

    expect((await search(stranger.token, workspace._id, 'apollo')).status).toBe(404);
    expect((await http().get(`${BASE}/workspaces/${workspace._id}/search?q=apollo`)).status).toBe(401);
  });

  it('asks for at least two characters', async () => {
    const { owner, workspace } = await team();

    for (const q of [undefined, '', ' ', 'a', ' a ', 'x'.repeat(101)]) {
      const res = await search(owner.token, workspace._id, q);
      expect(res.status).toBe(400);
    }
    expect((await search(owner.token, workspace._id, 'ap')).status).toBe(200);
  });

  it('no longer finds a deleted task, a deleted project or someone who left', async () => {
    const { owner, ana, workspace, project } = await team();
    const task = await makeTask(owner.token, project._id, 'Short lived');
    await http().delete(`${BASE}/tasks/${task._id}`).set(authed(owner.token));
    await http().delete(`${BASE}/workspaces/${workspace._id}/members/${ana.user._id}`).set(authed(owner.token));

    const afterTask = (await search(owner.token, workspace._id, 'short')).body.data;
    expect(afterTask.tasks).toEqual([]);
    expect((await search(owner.token, workspace._id, ana.user.name.slice(0, 4))).body.data.people).toEqual([]);

    await http().delete(`${BASE}/projects/${project._id}`).set(authed(owner.token));
    expect((await search(owner.token, workspace._id, 'apollo')).body.data.projects).toEqual([]);
  });
});
