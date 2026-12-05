// "@Name" mentions, used by comments and chat. `members` is the workspace member list:
// [{ user: { _id, name, avatar } }].

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const nameOf = (members, id) => members.find((m) => m.user?._id === id)?.user.name;

// The picked people whose "@Name" is still in the text (deleting the name un-mentions them).
// People no longer in the workspace are dropped: the server would refuse them.
export const mentionsInText = (text, pickedIds, members) =>
  pickedIds.filter((id) => {
    const name = nameOf(members, id);
    return name && text.includes(`@${name}`);
  });

// Splits a text into plain and "@Name" parts for the people it mentions:
// [{ text, mention: boolean }]. Longest names first, so "@Ana Lopez" wins over "@Ana".
export const splitMentions = (text, mentionIds, members) => {
  const names = mentionIds
    .map((id) => nameOf(members, id))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return [{ text, mention: false }];

  const pattern = new RegExp(`(${names.map((n) => `@${escapeRegex(n)}`).join('|')})`, 'g');
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, mention: names.some((n) => part === `@${n}`) }));
};
