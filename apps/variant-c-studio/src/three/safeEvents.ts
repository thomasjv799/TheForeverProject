import { events } from '@react-three/fiber';

type Store = Parameters<typeof events>[0];
/** R3F v8 can call events.connect(null) when a Canvas unmounts before its first frame; ignore that. */
export const safeEvents = (store: Store) => {
  const em = events(store);
  const connect = em.connect;
  em.connect = (target: HTMLElement) => { if (target) connect?.(target); };
  return em;
};
