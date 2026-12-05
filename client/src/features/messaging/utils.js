export const MAX_MESSAGE_LENGTH = 4000; // the server's limit
export const CHANNEL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,39}$/; // as in the server's validation

// Messages from the same person within this time share one name and avatar.
const GROUP_WINDOW_MS = 5 * 60_000;

// ---- Keeping a loaded message list current (these change the RTK Query cache draft) ----

// Adds a message in time order, or replaces it if it is already there (your own message arrives twice: as
// the reply to sending it and as a live push).
export const upsertMessage = (messages, message) => {
  const index = messages.findIndex((m) => m._id === message._id);
  if (index >= 0) {
    messages[index] = message;
    return;
  }
  let at = messages.length;
  while (at > 0 && messages[at - 1].createdAt > message.createdAt) at -= 1;
  messages.splice(at, 0, message);
};

// For edits and deletions: a message that is not loaded (older than what is on screen) is not added.
export const replaceMessage = (messages, message) => {
  const index = messages.findIndex((m) => m._id === message._id);
  if (index >= 0) messages[index] = message;
};

// ---- Channels ----

export const channelTitle = (channel) =>
  channel.type === 'direct' ? (channel.otherMember?.name ?? 'Deleted user') : `# ${channel.name}`;

// Public channels: "#general" first, then by name. Direct conversations: the most recently active first.
export const splitChannels = (channels) => ({
  publicChannels: channels
    .filter((c) => c.type === 'public')
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)),
  directChannels: channels
    .filter((c) => c.type === 'direct')
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt)),
});

// ---- Showing messages ----

const dayFormatter = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' });
const longDayFormatter = new Intl.DateTimeFormat('en', { dateStyle: 'long' });

const dayKey = (value) => new Date(value).toDateString();

export const dayLabel = (value, now = new Date()) => {
  const date = new Date(value);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (dayKey(date) === dayKey(now)) return 'Today';
  if (dayKey(date) === dayKey(yesterday)) return 'Yesterday';
  return (date.getFullYear() === now.getFullYear() ? dayFormatter : longDayFormatter).format(date);
};

// [{ message, newDay, grouped }] for the list: where to draw a date line, and which messages continue the
// previous person's block.
export const toRows = (messages) =>
  messages.map((message, i) => {
    const previous = messages[i - 1];
    const newDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt);
    const grouped =
      !newDay &&
      previous.senderId === message.senderId &&
      new Date(message.createdAt) - new Date(previous.createdAt) < GROUP_WINDOW_MS;
    return { message, newDay, grouped };
  });

export const typingText = (names) => {
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return 'Several people are typing…';
};
