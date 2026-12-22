import { useSyncExternalStore } from 'react';

const query = () => (typeof window === 'undefined' ? null : window.matchMedia?.('(min-width: 900px)'));
const subscribe = listener => { const list = query(); list?.addEventListener?.('change', listener); return () => list?.removeEventListener?.('change', listener); };
/** Two columns, or one. Used only where a box may be on the page once. */
export const useWide = () => useSyncExternalStore(subscribe, () => query()?.matches ?? true, () => true);
