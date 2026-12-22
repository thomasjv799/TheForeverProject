/**
 * What has been loaded from the API (#56). Pages name the slices of the store they show (`Needs`, `useSlices`);
 * each slice is asked for once however many ask, shows at once when it's already here, and is refreshed quietly.
 * `ready` means a load arrived, so an empty list is really empty. Mock mode is always ready.
 */
import { useCallback, useEffect } from 'react';
import { create } from 'zustand';
import { changes } from '@data/apiBase';
import { usesApi } from './data/source';

export type Slice = 'members' | 'workspace' | 'functions' | 'events' | 'tasks' | 'budget' | 'sources' | 'guests' | 'guestSummary' | 'hotels' | 'pickups'
  | 'vendors' | 'vendorSummary' | 'shopping' | 'documents' | 'challenge' | 'grooming' | 'goals' | 'habits' | 'journal'
  | 'partnerStatus' | 'partnerGoals' | 'partnerGrooming' | 'activity' | 'connections' | 'alerts' | 'memories' | 'trip' | 'decisions' | `sheet:${string}` | `checkin:${string}`;

/** How the store fills its slices; store.ts hands it over with `connect`. */
interface Source {
  /** A slice's name in a sentence. */
  name: (s: Slice) => string;
  /** Whether the viewer's role may read it; what they may not is never asked for. */
  allowed: (s: Slice) => boolean;
  /** Fetches it and returns how to show it; null if an edit made meanwhile should stay. */
  fetch: (s: Slice) => Promise<(() => void) | null>;
  /** An edit is waiting to be sent or being saved. */
  busy: () => boolean;
  say: (text: string) => void;
}
let source: Source;
export const connect = (s: Source) => { source = s; };

type Status = 'loading' | 'ready' | 'failed';
const useLoads = create<Partial<Record<Slice, Status>>>(() => ({}));
const mark = (s: Slice, status: Status) => useLoads.setState({ [s]: status });
export const markReady = (s: Slice) => mark(s, 'ready');
const isReady = (s: Slice) => useLoads.getState()[s] === 'ready';

/** `edits`: how many edits there had been when it was asked for. */
interface Run { promise: Promise<void>; at: number; edits: number; pending: boolean }
const runs = new Map<Slice, Run>();
/** A page mounts twice while the one before it fades out; that is one visit, not two. */
const SAME_VISIT = 1500;

function start(s: Slice, afterWrite: boolean): Promise<void> {
  const run: Run = { promise: Promise.resolve(), at: performance.now(), edits: changes(), pending: true };
  runs.set(s, run);
  run.promise = load(s, run, afterWrite).finally(() => { run.pending = false; });
  return run.promise;
}

async function load(s: Slice, run: Run, afterWrite: boolean): Promise<void> {
  const had = isReady(s);
  if (!had) mark(s, 'loading');
  const newer = () => runs.get(s) !== run ? runs.get(s)!.promise : null;
  try {
    // Members name the viewer, and every slice keys members by their slug (#27).
    if (s !== 'members') await need('members');
    for (let tries = 1; ; tries++) {
      const before = changes(), clean = !source.busy();
      const show = await source.fetch(s);
      if (newer()) return newer()!;
      // An answer from before an edit would undo it on screen: keep what's there, or ask again.
      const edited = !clean || source.busy() || changes() !== before;
      if (had && (!show || (edited && !afterWrite))) return;
      if (tries < (afterWrite ? 2 : 3) && (!show || edited)) continue;
      if (!show) throw new Error('Try again.');
      show(); mark(s, 'ready');
      return;
    }
  } catch (e) {
    if (newer()) return newer()!;
    if (had) { source.say(`Couldn't refresh ${source.name(s)}: ${(e as Error).message}`); return; }
    mark(s, 'failed');
    throw new Error(`Couldn't load ${source.name(s)}. Try again.`);
  }
}

/** For a page that shows the slice: loads it, or refreshes it quietly. Rejects only if there is nothing to show. */
export function ensure(s: Slice): Promise<void> {
  if (!usesApi || !source.allowed(s)) return Promise.resolve();
  const run = runs.get(s);
  // One asked for before an edit isn't shared: it may not have it.
  if (run && run.edits === changes() && (run.pending || (isReady(s) && performance.now() - run.at < SAME_VISIT))) return run.pending ? run.promise : Promise.resolve();
  if (isReady(s) && source.busy()) return Promise.resolve();
  return start(s, false);
}

/** For an action that reads the slice: waits until it has been loaded, however long ago. */
export const need = (s: Slice): Promise<void> => isReady(s) ? Promise.resolve() : ensure(s);

/** After a write: asks again, whatever is under way. A slice no page has asked for stays unloaded. */
export async function reload(...slices: Slice[]): Promise<void> {
  if (!usesApi) return;
  await Promise.all(slices.filter(s => source.allowed(s) && (isReady(s) || runs.get(s)?.pending)).map(s => start(s, true).catch(() => undefined)));
}

/** Loads what a screen shows, and says how that is going. */
export function useSlices(slices: Slice[]): { ready: boolean; failed: string[]; retry: () => void; allowed: boolean } {
  const key = slices.join(' ');
  const status = useLoads();
  const all = useCallback((get: (s: Slice) => Promise<void>) => { if (key) for (const s of key.split(' ') as Slice[]) get(s).catch(() => undefined); }, [key]);
  useEffect(() => all(ensure), [all]);
  const asked = usesApi ? slices.filter(s => source.allowed(s)) : [];
  return {
    ready: asked.every(s => status[s] === 'ready'),
    failed: [...new Set(asked.filter(s => status[s] === 'failed').map(s => source.name(s)))],
    retry: () => all(need),
    allowed: !usesApi || asked.length === slices.length,
  };
}
