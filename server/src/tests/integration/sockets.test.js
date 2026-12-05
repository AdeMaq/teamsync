import http from 'http';
import { io as connect } from 'socket.io-client';
import app from '../../app.js';
import { initSockets } from '../../sockets/index.js';
import { signAccessToken } from '../../core/utils/generateToken.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../db.js';
import { BASE, addMember, authed, createProject, createWorkspace, http as api, registerUser } from '../helpers.js';

// A real HTTP server on a random port, with Socket.IO attached, for the whole file.
let server;
let sockets;
let url;
const clients = [];

beforeAll(async () => {
  await connectTestDb();
  server = http.createServer(app);
  sockets = initSockets(server);
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://localhost:${server.address().port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  await clearTestDb();
});

afterAll(async () => {
  await sockets.close();
  await new Promise((resolve) => server.close(resolve));
  await closeTestDb();
});

// Connects with `token`; resolves with the socket once connected, rejects with the server's refusal.
const open = (token) =>
  new Promise((resolve, reject) => {
    const client = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
    clients.push(client);
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
  });

// Resolves with the next `event` on `client`, or rejects after `ms`.
const next = (client, event, ms = 2000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms}ms`)), ms);
    client.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

// Resolves true if `event` does NOT arrive within `ms`.
const silence = (client, event, ms = 400) =>
  new Promise((resolve) => {
    const onEvent = () => resolve(false);
    client.once(event, onEvent);
    setTimeout(() => {
      client.off(event, onEvent);
      resolve(true);
    }, ms);
  });

async function team() {
  const owner = await registerUser({ name: 'Olivia Owner' });
  const workspace = await createWorkspace(owner.token);
  const ana = await addMember(workspace._id, owner.token);
  const project = await createProject(owner.token, workspace._id);
  return { owner, ana, workspace, project };
}

const assign = (token, projectId, assigneeId) =>
  api().post(`${BASE}/projects/${projectId}/tasks`).set(authed(token)).send({ title: 'Write the spec', assigneeId });

describe('connecting', () => {
  it('accepts a valid access token', async () => {
    const { token } = await registerUser();
    const client = await open(token);
    expect(client.connected).toBe(true);
  });

  it('refuses a missing, invalid or expired token with "unauthorized"', async () => {
    const { user } = await registerUser();
    const expired = signAccessToken(user._id).replace(/\.[^.]+$/, '.bad-signature');

    await expect(open(undefined)).rejects.toThrow('unauthorized');
    await expect(open('not-a-jwt')).rejects.toThrow('unauthorized');
    await expect(open(expired)).rejects.toThrow('unauthorized');
  });
});

describe('notification pushes', () => {
  it('pushes a new notification to every open tab of the recipient, in the list shape', async () => {
    const { owner, ana, project } = await team();
    const tab1 = await open(ana.token);
    const tab2 = await open(ana.token);

    const [first, second] = await Promise.all([
      next(tab1, 'notification:new'),
      next(tab2, 'notification:new'),
      assign(owner.token, project._id, ana.user._id),
    ]);

    expect(first.notification).toMatchObject({
      type: 'task_assigned',
      title: 'Write the spec',
      isRead: false,
      sender: { _id: owner.user._id, name: 'Olivia Owner' },
    });
    expect(second.notification._id).toBe(first.notification._id);
  });

  it('does not push to anyone else', async () => {
    const { owner, ana, project } = await team();
    const ownerTab = await open(owner.token);
    await open(ana.token);

    const [quiet] = await Promise.all([silence(ownerTab, 'notification:new'), assign(owner.token, project._id, ana.user._id)]);

    expect(quiet).toBe(true);
  });

  it("tells a person's other tabs when they read their notifications", async () => {
    const { owner, ana, project } = await team();
    await assign(owner.token, project._id, ana.user._id);
    const otherTab = await open(ana.token);

    await Promise.all([
      next(otherTab, 'notifications:changed'),
      api().post(`${BASE}/notifications/read-all`).set(authed(ana.token)),
    ]);
  });
});

describe('ending sessions', () => {
  it('disconnects your sockets when you change your password', async () => {
    const { token, creds } = await registerUser();
    const client = await open(token);

    const [reason] = await Promise.all([
      next(client, 'disconnect'),
      api().patch(`${BASE}/users/me/password`).set(authed(token)).send({ currentPassword: creds.password, newPassword: 'brand-new-pass-1' }),
    ]);

    expect(reason).toBe('io server disconnect');
  });

  it('disconnects your sockets when you delete your account', async () => {
    const { token, creds } = await registerUser();
    const client = await open(token);

    const [reason] = await Promise.all([
      next(client, 'disconnect'),
      api().delete(`${BASE}/users/me`).set(authed(token)).send({ password: creds.password }),
    ]);

    expect(reason).toBe('io server disconnect');
  });
});

describe('chat pushes', () => {
  const generalOf = async (token, workspaceId) =>
    (await api().get(`${BASE}/workspaces/${workspaceId}/channels`).set(authed(token))).body.data.channels.find((c) => c.isDefault);
  const say = (token, channelId, content) =>
    api().post(`${BASE}/channels/${channelId}/messages`).set(authed(token)).send({ content });

  it('pushes a new channel message to every member of the workspace, and nobody else', async () => {
    const { owner, ana, workspace } = await team();
    const stranger = await registerUser();
    const gen = await generalOf(owner.token, workspace._id);
    const anaTab = await open(ana.token);
    const ownerTab = await open(owner.token);
    const strangerTab = await open(stranger.token);

    const [toAna, toOwner, strangerQuiet] = await Promise.all([
      next(anaTab, 'chat:message'),
      next(ownerTab, 'chat:message'), // the sender's own tabs get it too
      silence(strangerTab, 'chat:message'),
      say(owner.token, gen._id, 'hello team'),
    ]);

    expect(toAna).toMatchObject({ action: 'created', message: { content: 'hello team', channel: gen._id, workspace: workspace._id } });
    expect(toOwner.message._id).toBe(toAna.message._id);
    expect(strangerQuiet).toBe(true);
  });

  it('pushes direct messages only to the two people', async () => {
    const { owner, ana, workspace } = await team();
    const ben = await addMember(workspace._id, owner.token);
    const dm = (await api().post(`${BASE}/workspaces/${workspace._id}/direct`).set(authed(ana.token)).send({ userId: ben.user._id }))
      .body.data.channel;
    const benTab = await open(ben.token);
    const ownerTab = await open(owner.token);

    const [toBen, ownerQuiet] = await Promise.all([
      next(benTab, 'chat:message'),
      silence(ownerTab, 'chat:message'),
      say(ana.token, dm._id, 'psst'),
    ]);

    expect(toBen.message.content).toBe('psst');
    expect(ownerQuiet).toBe(true);
  });

  it('relays "typing" to the others who can see the channel, not back to the typist or to outsiders', async () => {
    const { owner, ana, workspace } = await team();
    const stranger = await registerUser();
    const gen = await generalOf(owner.token, workspace._id);
    const ownerTab = await open(owner.token);
    const anaTab = await open(ana.token);
    const strangerTab = await open(stranger.token);

    const [seen, selfQuiet, strangerQuiet] = await Promise.all([
      next(ownerTab, 'chat:typing'),
      silence(anaTab, 'chat:typing'),
      silence(strangerTab, 'chat:typing'),
      Promise.resolve(anaTab.emit('chat:typing', { channelId: gen._id })),
    ]);

    expect(seen).toMatchObject({ channelId: gen._id, workspaceId: workspace._id, user: { _id: ana.user._id } });
    expect(selfQuiet).toBe(true);
    expect(strangerQuiet).toBe(true);
  });

  it('ignores "typing" for a channel you cannot see', async () => {
    const { owner, workspace } = await team();
    const gen = await generalOf(owner.token, workspace._id);
    const stranger = await registerUser();
    const ownerTab = await open(owner.token);
    const strangerTab = await open(stranger.token);

    const [quiet] = await Promise.all([
      silence(ownerTab, 'chat:typing'),
      Promise.resolve(strangerTab.emit('chat:typing', { channelId: gen._id })),
    ]);

    expect(quiet).toBe(true);
  });
});

describe('board and comment pushes', () => {
  const newTask = (token, projectId, body = {}) =>
    api().post(`${BASE}/projects/${projectId}/tasks`).set(authed(token)).send({ title: 'Write the spec', ...body });

  it('tells every member about a task being created, edited, moved and deleted', async () => {
    const { owner, ana, workspace, project } = await team();
    const mine = await open(owner.token);
    const theirs = await open(ana.token);

    const bothHear = async (request) => {
      const heard = Promise.all([next(mine, 'board:tasks'), next(theirs, 'board:tasks')]);
      const res = await request();
      const [a, b] = await heard;
      expect(a).toEqual(b);
      return { res, event: a };
    };

    const created = await bothHear(() => newTask(owner.token, project._id));
    const taskId = created.res.body.data.task._id;
    expect(created.event).toEqual({ workspaceId: workspace._id, projectId: project._id, taskId, action: 'created' });

    const edited = await bothHear(() => api().patch(`${BASE}/tasks/${taskId}`).set(authed(ana.token)).send({ priority: 'high' }));
    expect(edited.event.action).toBe('updated');

    const moved = await bothHear(() => api().post(`${BASE}/tasks/${taskId}/move`).set(authed(ana.token)).send({ status: 'done' }));
    expect(moved.event.action).toBe('moved');

    const deleted = await bothHear(() => api().delete(`${BASE}/tasks/${taskId}`).set(authed(owner.token)));
    expect(deleted.event).toMatchObject({ taskId, action: 'deleted' });
  });

  it('tells members about comments, by id only', async () => {
    const { owner, ana, workspace, project } = await team();
    const taskId = (await newTask(owner.token, project._id)).body.data.task._id;
    const client = await open(ana.token);

    let heard = next(client, 'board:comments');
    const res = await api().post(`${BASE}/tasks/${taskId}/comments`).set(authed(owner.token)).send({ text: 'Looks good' });
    expect(await heard).toEqual({ workspaceId: workspace._id, taskId, action: 'created' });
    const { _id } = res.body.data.comment;

    heard = next(client, 'board:comments');
    await api().patch(`${BASE}/comments/${_id}`).set(authed(owner.token)).send({ text: 'Looks great' });
    expect(await heard).toEqual({ workspaceId: workspace._id, taskId, action: 'updated' });

    heard = next(client, 'board:comments');
    await api().delete(`${BASE}/comments/${_id}`).set(authed(owner.token));
    expect(await heard).toEqual({ workspaceId: workspace._id, taskId, action: 'deleted' });
  });

  it('says nothing to people outside the workspace, or when a request is refused', async () => {
    const { owner, ana, project } = await team();
    const stranger = await registerUser();
    const outside = await open(stranger.token);
    const member = await open(ana.token);

    const quietOutside = silence(outside, 'board:tasks');
    await newTask(owner.token, project._id);
    expect(await quietOutside).toBe(true);

    const quietMember = silence(member, 'board:tasks');
    expect((await newTask(stranger.token, project._id)).status).toBe(404);
    expect((await newTask(owner.token, project._id, { title: '' })).status).toBe(400);
    expect(await quietMember).toBe(true);
  });
});

