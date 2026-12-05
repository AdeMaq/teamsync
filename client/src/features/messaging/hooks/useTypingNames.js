import { useEffect, useRef, useState } from 'react';
import { useSocketEvent } from '../../../shared/hooks/useSocket';

// How long a "typing…" signal stays without a new one (the sender repeats it every 2 seconds).
const TYPING_TTL_MS = 4000;

// The names of the others typing in one channel right now. Use in a component keyed by the channel id.
export function useTypingNames(channelId) {
  const [typing, setTyping] = useState({}); // userId -> name
  const timers = useRef(new Map());

  const remove = (userId) => {
    clearTimeout(timers.current.get(userId));
    timers.current.delete(userId);
    setTyping((current) => {
      if (!(userId in current)) return current;
      const next = { ...current };
      delete next[userId];
      return next;
    });
  };

  useSocketEvent('chat:typing', ({ channelId: from, user }) => {
    if (from !== channelId) return;
    clearTimeout(timers.current.get(user._id));
    timers.current.set(user._id, setTimeout(() => remove(user._id), TYPING_TTL_MS));
    setTyping((current) => ({ ...current, [user._id]: user.name }));
  });

  // Their message arrived: they are no longer typing.
  useSocketEvent('chat:message', ({ action, message }) => {
    if (action === 'created' && message.channel === channelId) remove(message.senderId);
  });

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return Object.values(typing);
}
