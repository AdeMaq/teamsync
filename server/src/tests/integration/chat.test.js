import Channel from '../../modules/messages/channels.model.js';
import Message from '../../modules/messages/messages.model.js';
import Notification from '../../modules/notifications/notifications.model.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../db.js';
import { BASE, addMember, authed, createWorkspace, http, registerUser } from '../helpers.js';

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(closeTestDb);

const channelsUrl = (workspaceId) => `${BASE}/workspaces/${workspaceId}/channels`;
const listChannels = (token, workspaceId) => http().get(channelsUrl(workspaceId)).set(authed(token));
const createChannel = (token, workspaceId, body) => http().post(channelsUrl(workspaceId)).set(authed(token)).send(body);
const openDirect = (token, workspaceId, userId) =>
  http().post(`${BASE}/workspaces/${workspaceId}/direct`).set(authed(token)).send({ userId });
const updateChannel = (token, id, body) => http().patch(`${BASE}/channels/${id}`).set(authed(token)).send(body);
const deleteChannel = (token, id) => http().delete(`${BASE}/channels/${id}`).set(authed(token));
const send = (token, channelId, body) => http().post(`${BASE}/channels/${channelId}/messages`).set(authed(token)).send(body);
const history = (token, channelId, query = '') => http().get(`${BASE}/channels/${channelId}/messages${query}`).set(authed(token));
const markRead = (token, channelId) => http().post(`${BASE}/channels/${channelId}/read`).set(authed(token));
const editMessage = (token, id, body) => http().patch(`${BASE}/messages/${id}`).set(authed(token)).send(body);
const deleteMessage = (token, id) => http().delete(`${BASE}/messages/${id}`).set(authed(token));

async function team() {
  const owner = await registerUser({ name: 'Olivia Owner' });
  const workspace = await createWorkspace(owner.token);
  const ana = await addMember(workspace._id, owner.token);
  const ben = await addMember(workspace._id, owner.token);
  return { owner, ana, ben, workspace };
}

const general = async (token, workspaceId) =>
  (await listChannels(token, workspaceId)).body.data.channels.find((c) => c.isDefault);

async function post(token, channelId, content, extra = {}) {
  const res = await send(token, channelId, { content, ...extra });
  if (res.status !== 201) throw new Error(`send failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.message;
}

describe('channels', () => {
  it('every workspace gets #general automatically, once', async () => {
    const { owner, ana, workspace } = await team();

    const res = await listChannels(owner.token, workspace._id);
    await listChannels(ana.token, workspace._id);

    expect(res.status).toBe(200);
    expect(res.body.data.channels).toHaveLength(1);
    expect(res.body.data.channels[0]).toMatchObject({ name: 'general', type: 'public', isDefault: true, unreadCount: 0, canManage: false });
    expect(await Channel.countDocuments({ workspace: workspace._id })).toBe(1);
  });

  it('lets any member create a public channel that everyone sees', async () => {
    const { owner, ana, workspace } = await team();

    const res = await createChannel(ana.token, workspace._id, { name: '  Design-Review ', description: 'Mocks' });

    expect(res.status).toBe(201);
    expect(res.body.data.channel).toMatchObject({ name: 'design-review', description: 'Mocks', type: 'public', canManage: true, createdBy: ana.user._id });
    const names = (await listChannels(owner.token, workspace._id)).body.data.channels.map((c) => c.name);
    expect(names).toEqual(['general', 'design-review']);
  });

  it('validates names and refuses duplicates', async () => {
    const { owner, workspace } = await team();
    await createChannel(owner.token, workspace._id, { name: 'random' });

    expect((await createChannel(owner.token, workspace._id, { name: 'random' })).status).toBe(409);
    expect((await createChannel(owner.token, workspace._id, { name: 'general' })).status).toBe(409);
    expect((await createChannel(owner.token, workspace._id, { name: 'has spaces' })).status).toBe(400);
    expect((await createChannel(owner.token, workspace._id, { name: 'x' })).status).toBe(400);
    expect((await createChannel(owner.token, workspace._id, { name: '-dash-first' })).status).toBe(400);
  });

  it('lets the creator or an admin rename or delete a channel, never #general, and not other members', async () => {
    const { owner, ana, ben, workspace } = await team();
    const channel = (await createChannel(ana.token, workspace._id, { name: 'ideas' })).body.data.channel;
    const gen = await general(owner.token, workspace._id);

    expect((await updateChannel(ben.token, channel._id, { name: 'hijack' })).status).toBe(403);
    expect((await updateChannel(ana.token, channel._id, { name: 'big-ideas' })).body.data.channel.name).toBe('big-ideas');
    expect((await updateChannel(owner.token, gen._id, { name: 'lobby' })).status).toBe(403);
    expect((await deleteChannel(owner.token, gen._id)).status).toBe(403);

    await post(ben.token, channel._id, 'goes with the channel');
    expect((await deleteChannel(owner.token, channel._id)).status).toBe(200);
    expect(await Channel.findById(channel._id)).toBeNull();
    expect(await Message.countDocuments({ channel: channel._id })).toBe(0);
  });

  it('hides channels from people outside the workspace', async () => {
    const { owner, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    const stranger = await registerUser();

    expect((await listChannels(stranger.token, workspace._id)).status).toBe(404);
    expect((await history(stranger.token, gen._id)).status).toBe(404);
    expect((await send(stranger.token, gen._id, { content: 'hi' })).status).toBe(404);
  });
});

describe('direct conversations', () => {
  it('starts one between two members, and returns the same one from either side', async () => {
    const { ana, ben, workspace } = await team();

    const first = await openDirect(ana.token, workspace._id, ben.user._id);
    const second = await openDirect(ben.token, workspace._id, ana.user._id);

    expect(first.status).toBe(200);
    expect(first.body.data.channel).toMatchObject({ type: 'direct', name: '', otherMember: { _id: ben.user._id } });
    expect(second.body.data.channel._id).toBe(first.body.data.channel._id);
    expect(second.body.data.channel.otherMember._id).toBe(ana.user._id);
    expect(await Channel.countDocuments({ type: 'direct' })).toBe(1);
  });

  it('is private to its two people, even from workspace admins', async () => {
    const { owner, ana, ben, workspace } = await team();
    const dm = (await openDirect(ana.token, workspace._id, ben.user._id)).body.data.channel;
    await post(ana.token, dm._id, 'just us');

    const ownerChannels = (await listChannels(owner.token, workspace._id)).body.data.channels;
    expect(ownerChannels.map((c) => c._id)).not.toContain(dm._id);
    expect((await history(owner.token, dm._id)).status).toBe(404);
    expect((await send(owner.token, dm._id, { content: 'hi' })).status).toBe(404);
    expect((await deleteChannel(owner.token, dm._id)).status).toBe(404); // not even told it exists
  });

  it('refuses yourself and people outside the workspace', async () => {
    const { ana, workspace } = await team();
    const stranger = await registerUser();

    expect((await openDirect(ana.token, workspace._id, ana.user._id)).status).toBe(400);
    expect((await openDirect(ana.token, workspace._id, stranger.user._id)).status).toBe(400);
  });
});

describe('messages', () => {
  it('sends and lists messages oldest first, with the sender and what you may do', async () => {
    const { owner, ana, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    await post(owner.token, gen._id, 'first');
    await post(ana.token, gen._id, '  second  ');

    const res = await history(ana.token, gen._id);

    expect(res.status).toBe(200);
    expect(res.body.data.hasMore).toBe(false);
    expect(res.body.data.messages.map((m) => m.content)).toEqual(['first', 'second']);
    expect(res.body.data.messages[1]).toMatchObject({ sender: { _id: ana.user._id }, canEdit: true, canDelete: true, deleted: false });
    expect(res.body.data.messages[0]).toMatchObject({ canEdit: false, canDelete: false });
  });

  it('pages back through older messages with `before`', async () => {
    const { owner, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    for (let i = 1; i <= 5; i += 1) await post(owner.token, gen._id, `m${i}`);

    const latest = (await history(owner.token, gen._id, '?limit=2')).body.data;
    expect(latest.messages.map((m) => m.content)).toEqual(['m4', 'm5']);
    expect(latest.hasMore).toBe(true);

    const older = (await history(owner.token, gen._id, `?limit=2&before=${latest.messages[0]._id}`)).body.data;
    expect(older.messages.map((m) => m.content)).toEqual(['m2', 'm3']);

    const oldest = (await history(owner.token, gen._id, `?limit=2&before=${older.messages[0]._id}`)).body.data;
    expect(oldest.messages.map((m) => m.content)).toEqual(['m1']);
    expect(oldest.hasMore).toBe(false);

    expect((await history(owner.token, gen._id, '?before=0123456789abcdef01234567')).status).toBe(400);
  });

  it('validates the content', async () => {
    const { owner, workspace } = await team();
    const gen = await general(owner.token, workspace._id);

    expect((await send(owner.token, gen._id, { content: '   ' })).status).toBe(400);
    expect((await send(owner.token, gen._id, { content: 'x'.repeat(4001) })).status).toBe(400);
  });

  it('lets only the author edit, marking the message as edited', async () => {
    const { owner, ana, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    const message = await post(ana.token, gen._id, 'typo');

    expect((await editMessage(owner.token, message._id, { content: 'hijack' })).status).toBe(403);
    const res = await editMessage(ana.token, message._id, { content: 'fixed' });
    expect(res.body.data.message).toMatchObject({ content: 'fixed' });
    expect(res.body.data.message.editedAt).not.toBeNull();
  });

  it('lets the author or an admin delete; the message stays as a placeholder', async () => {
    const { owner, ana, ben, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    const mine = await post(ana.token, gen._id, 'oops');
    const other = await post(ana.token, gen._id, 'moderate me');

    expect((await deleteMessage(ben.token, mine._id)).status).toBe(403);
    expect((await deleteMessage(ana.token, mine._id)).status).toBe(200);
    expect((await deleteMessage(owner.token, other._id)).status).toBe(200); // workspace owner moderates

    const messages = (await history(ben.token, gen._id)).body.data.messages;
    expect(messages.map((m) => [m.deleted, m.content])).toEqual([
      [true, ''],
      [true, ''],
    ]);
    expect((await editMessage(ana.token, mine._id, { content: 'back' })).status).toBe(409);
  });
});

describe('unread counts', () => {
  it("counts other people's messages since you last read, and resets when you read", async () => {
    const { owner, ana, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    await post(owner.token, gen._id, 'one');
    await post(owner.token, gen._id, 'two');
    await post(ana.token, gen._id, 'my own does not count');

    const unread = async (token) => (await general(token, workspace._id)).unreadCount;

    expect(await unread(ana.token)).toBe(0); // sending marks the channel read for the sender
    await post(owner.token, gen._id, 'three');
    expect(await unread(ana.token)).toBe(1);
    expect(await unread(owner.token)).toBe(0);

    await markRead(ana.token, gen._id);
    expect(await unread(ana.token)).toBe(0);
  });

  it('starts from when a new member joined, not the whole history', async () => {
    const { owner, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    await post(owner.token, gen._id, 'before you came');

    const late = await addMember(workspace._id, owner.token);
    expect((await general(late.token, workspace._id)).unreadCount).toBe(0);

    await post(owner.token, gen._id, 'welcome!');
    expect((await general(late.token, workspace._id)).unreadCount).toBe(1);
  });
});

describe('mentions and notifications', () => {
  it('notifies people @mentioned in a channel, with a link to it', async () => {
    const { owner, ana, ben, workspace } = await team();
    const gen = await general(owner.token, workspace._id);

    await post(owner.token, gen._id, '@Ana can you look?', { mentions: [ana.user._id] });

    const [n] = await Notification.find({ recipient: ana.user._id });
    expect(n).toMatchObject({ type: 'mention', title: '#general', message: '@Ana can you look?', link: `/messages?channel=${gen._id}` });
    expect(await Notification.countDocuments({ recipient: ben.user._id })).toBe(0);
  });

  it('notifies the other person of a direct message', async () => {
    const { ana, ben, workspace } = await team();
    const dm = (await openDirect(ana.token, workspace._id, ben.user._id)).body.data.channel;

    await post(ana.token, dm._id, 'hey');

    expect(await Notification.find({ recipient: ben.user._id }).lean()).toMatchObject([{ type: 'message', title: 'Direct message' }]);
    expect(await Notification.countDocuments({ recipient: ana.user._id })).toBe(0);
  });

  it('reading a conversation clears its notifications, only for the reader', async () => {
    const { owner, ana, ben, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    const dm = (await openDirect(owner.token, workspace._id, ana.user._id)).body.data.channel;
    await post(owner.token, gen._id, '@Ana @Ben', { mentions: [ana.user._id, ben.user._id] });
    await post(owner.token, dm._id, 'and privately');

    await markRead(ana.token, gen._id);

    const unread = (userId) => Notification.find({ recipient: userId, isRead: false }).lean();
    expect(await unread(ana.user._id)).toMatchObject([{ type: 'message' }]); // the direct one stays until read
    expect(await unread(ben.user._id)).toHaveLength(1);
  });

  it('does not tell someone outside a direct conversation they were mentioned in it', async () => {
    const { owner, ana, ben, workspace } = await team();
    const dm = (await openDirect(ana.token, workspace._id, ben.user._id)).body.data.channel;

    await post(ana.token, dm._id, 'cc @Olivia', { mentions: [owner.user._id] });

    expect(await Notification.countDocuments({ recipient: owner.user._id })).toBe(0);
  });

  it('refuses mentions of non-members, and removes notifications of a deleted message', async () => {
    const { owner, ana, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    const stranger = await registerUser();

    expect((await send(owner.token, gen._id, { content: 'hi', mentions: [stranger.user._id] })).status).toBe(400);

    const message = await post(owner.token, gen._id, '@Ana', { mentions: [ana.user._id] });
    expect(await Notification.countDocuments({ recipient: ana.user._id })).toBe(1);
    await deleteMessage(owner.token, message._id);
    expect(await Notification.countDocuments({ recipient: ana.user._id })).toBe(0);
  });
});

describe('clean-up', () => {
  it('deleting the workspace removes its channels and messages', async () => {
    const { owner, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    await post(owner.token, gen._id, 'bye');

    await http().delete(`${BASE}/workspaces/${workspace._id}`).set(authed(owner.token)).send({ confirmName: workspace.name });

    expect(await Channel.countDocuments()).toBe(0);
    expect(await Message.countDocuments()).toBe(0);
  });

  it('a deleted account keeps its messages, shown without a sender', async () => {
    const { owner, ana, workspace } = await team();
    const gen = await general(owner.token, workspace._id);
    await post(ana.token, gen._id, 'still here');

    await http().delete(`${BASE}/users/me`).set(authed(ana.token)).send({ password: ana.creds.password });

    const [message] = (await history(owner.token, gen._id)).body.data.messages;
    expect(message).toMatchObject({ content: 'still here', sender: null, senderId: ana.user._id });
  });

  it('someone who leaves the workspace loses access to its channels and direct messages', async () => {
    const { owner, ana, ben, workspace } = await team();
    const dm = (await openDirect(ana.token, workspace._id, ben.user._id)).body.data.channel;

    await http().delete(`${BASE}/workspaces/${workspace._id}/members/${ana.user._id}`).set(authed(owner.token));

    expect((await history(ana.token, dm._id)).status).toBe(404);
    expect((await history(ben.token, dm._id)).status).toBe(200); // the other person keeps the conversation
  });
});
