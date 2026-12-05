import { useSyncExternalStore } from 'react';

const subscribe = (onChange) => {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
};

// False while the tab is in the background (so nothing is counted as "seen" there).
export const useDocumentVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState === 'visible');
