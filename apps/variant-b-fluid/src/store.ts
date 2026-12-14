import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as M from '@mock';
import type { Task, CalendarEvent, Guest, RSVP, BudgetCategory, BudgetColumn, Vendor, Habit, Goal, JournalEntry, Memory, Decision, ShoppingItem, Board, MemberId, Doc, ChallengeRule, DayLog, GroomingRoutine, Appointment, OutfitPlan, Trip, WeddingFunction, RunSheetItem, Workspace, Contribution } from '@mock';
import * as tasksApi from '@data/tasksApi';
import * as calendarApi from '@data/calendarApi';
import * as budgetApi from '@data/budgetApi';
import { defaultPermissions } from './data/extra';
import { usesApi } from './data/source';
import * as sync from './data/sync';

export type Theme = 'system' | 'light' | 'dark';
export type Space = 'our' | 'my';
export const uid = (p: string) => p + Math.random().toString(36).slice(2, 8);
export const newId = uid;

export interface Lists {
  tasks: Task[]; events: CalendarEvent[]; guests: Guest[]; vendors: Vendor[]; decisions: Decision[]; memories: Memory[]; shopping: ShoppingItem[]; docs: Doc[];
  habits: Habit[]; goals: Goal[]; journal: JournalEntry[]; routines: GroomingRoutine[]; appointments: Appointment[]; outfits: OutfitPlan[]; chalRules: ChallengeRule[];
}
export type ListKey = keyof Lists;
export type Mode = 'Flexible' | 'Steady' | 'Hard';

export interface State extends Lists {
  theme: Theme; space: Space; onboarded: boolean; onboardingDismissed: boolean;
  snoozed: Record<string, string>;
  arrived: Record<string, boolean>;
  transportAssign: Record<string, { car: string; driver: string }>;
  categories: BudgetCategory[]; columns: BudgetColumn[]; collapsed: Record<string, boolean>;
  paidPayments: string[];
  chalMode: Mode; chalLog: DayLog[]; weeklyPhotos: M.Challenge['weeklyPhotos']; nudged: boolean;
  boards: Board[]; reactions: Record<string, 'heart' | 'maybe' | 'no' | undefined>;
  trip: Trip;
  regDocs: Record<string, boolean>; regSteps: Record<string, boolean>;
  perms: Record<MemberId, Record<string, boolean>>; settings: Record<string, boolean>;
  notifRead: Record<string, boolean>;
  functionsEdit: Record<string, Partial<M.WeddingFunction>>;
  /** The wedding itself: read only on these screens; from the API in api mode. */
  workspace: Workspace; functions: WeddingFunction[]; runSheets: Record<string, RunSheetItem[]>; contributions: Contribution[];
  /** Api mode: read every API-backed slice from the server. */
  loadAll: () => Promise<void>;
  set: (p: Partial<State>) => void;
  upsert: <K extends ListKey>(k: K, item: Lists[K][number], atStart?: boolean) => void;
  remove: <K extends ListKey>(k: K, id: string) => void;
  patchTask: (id: string, p: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  snoozeTask: (id: string, days?: number) => void;
  addTask: (t: Partial<Task> & { title: string }) => void;
  setRsvp: (gid: string, fn: string, r: RSVP) => void;
  patchGuest: (id: string, p: Partial<Guest>) => void;
  setBudget: (fn: (c: BudgetCategory[]) => BudgetCategory[]) => void;
  setLog: (date: string, p: Partial<DayLog>) => void;
  reset: () => void;
}

const clone = <T,>(x: T): T => structuredClone(x);
const initial = () => ({
  theme: 'system' as Theme, space: 'our' as Space, onboarded: false, onboardingDismissed: false,
  tasks: clone(M.tasks) as Task[], events: clone(M.calendar) as CalendarEvent[], guests: clone(M.guests) as Guest[], vendors: clone(M.vendors) as Vendor[],
  decisions: clone(M.decisions) as Decision[], memories: clone(M.memories) as Memory[], shopping: clone(M.shopping) as ShoppingItem[], docs: clone(M.documents) as Doc[],
  habits: clone(M.habits) as Habit[], goals: clone(M.goals) as Goal[], journal: clone(M.journal) as JournalEntry[],
  routines: clone(M.grooming.routines) as GroomingRoutine[], appointments: clone(M.grooming.appointments) as Appointment[], outfits: clone(M.grooming.outfits) as OutfitPlan[],
  chalRules: clone(M.challenge.rules) as ChallengeRule[],
  snoozed: {} as Record<string, string>,
  arrived: {} as Record<string, boolean>,
  transportAssign: {} as Record<string, { car: string; driver: string }>,
  categories: clone(M.budgetCategories) as BudgetCategory[], columns: clone(M.budgetColumns) as BudgetColumn[], collapsed: {} as Record<string, boolean>,
  paidPayments: [] as string[],
  chalMode: M.challenge.mode as Mode, chalLog: clone(M.challenge.log) as DayLog[], weeklyPhotos: clone(M.challenge.weeklyPhotos), nudged: false,
  boards: clone(M.boards) as Board[], reactions: {} as Record<string, 'heart' | 'maybe' | 'no' | undefined>,
  trip: clone(M.trip) as Trip,
  regDocs: {} as Record<string, boolean>, regSteps: {} as Record<string, boolean>,
  perms: clone(defaultPermissions), settings: { digest: true, email: false, quiet: true, privateDefault: true, notify: true } as Record<string, boolean>,
  notifRead: {} as Record<string, boolean>,
  functionsEdit: {} as Record<string, Partial<M.WeddingFunction>>,
  workspace: clone(M.workspace) as Workspace, functions: (usesApi ? [] : clone(M.functions)) as WeddingFunction[],
  runSheets: (usesApi ? {} : clone(M.runSheets)) as Record<string, RunSheetItem[]>, contributions: (usesApi ? [] : clone(M.contributions)) as Contribution[],
  ...(usesApi ? { tasks: [] as Task[], events: [] as CalendarEvent[], categories: [] as BudgetCategory[], columns: [] as BudgetColumn[] } : {}),
});

/** Slices that come from the API in api mode: never saved in this browser then. */
const API_SLICES = ['tasks', 'events', 'categories', 'columns', 'workspace', 'functions', 'runSheets', 'contributions'];
/** Slices these screens never change, so a saved copy would only go stale. */
const READ_ONLY = ['workspace', 'functions', 'runSheets', 'contributions'];
/** `p` less the slices the API owns (in api mode; in mock mode, all of `p`). */
function withoutApiSlices<T extends object>(p: T): Partial<T> {
  return usesApi ? Object.fromEntries(Object.entries(p).filter(([k]) => !API_SLICES.includes(k))) as Partial<T> : p;
}
/** The calendar loads this many days either side of today, as Variant A's does. */
const CALENDAR_BEFORE = 60, CALENDAR_AFTER = 300;

const isoPlus = (n: number) => { const [y, m, d] = M.workspace.today.split('-').map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export const useStore = create<State>()(persist((set, get) => ({
  ...initial(),
  set: p => set(p),
  upsert: (k, item, atStart) => set(s => {
    const list = s[k] as { id: string }[]; const it = item as { id: string };
    const next = list.some(x => x.id === it.id) ? list.map(x => (x.id === it.id ? it : x)) : atStart ? [it, ...list] : [...list, it];
    return { [k]: next } as Partial<State>;
  }),
  remove: (k, id) => set(s => ({ [k]: (s[k] as { id: string }[]).filter(x => x.id !== id) }) as Partial<State>),
  patchTask: (id, p) => set({ tasks: get().tasks.map(t => (t.id === id ? { ...t, ...p } : t)) }),
  toggleTask: id => set({ tasks: get().tasks.map(t => (t.id === id ? { ...t, status: t.status === 'done' ? 'todo' : 'done' } : t)) }),
  deleteTask: id => set({ tasks: get().tasks.filter(t => t.id !== id) }),
  snoozeTask: (id, days = 1) => set({ tasks: get().tasks.map(t => (t.id === id ? { ...t, due: isoPlus(days) } : t)) }),
  addTask: t => set({ tasks: [{ id: uid('t'), owners: ['thomas'], due: M.workspace.today, status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: ['Created just now'], visibility: 'shared', ...t }, ...get().tasks] }),
  setRsvp: (gid, fn, r) => set({ guests: get().guests.map(g => (g.id === gid ? { ...g, rsvp: { ...g.rsvp, [fn]: r } } : g)) }),
  patchGuest: (id, p) => set({ guests: get().guests.map(g => (g.id === id ? { ...g, ...p } : g)) }),
  setBudget: fn => set({ categories: fn(get().categories) }),
  setLog: (date, p) => set({ chalLog: get().chalLog.map(l => (l.date === date ? { ...l, ...p } : l)) }),
  // In api mode, never reset what's on the server: put the rest back and reload the API's.
  reset: () => {
    if (!usesApi) { set(initial()); return; }
    sync.fromServer(() => set(withoutApiSlices(initial())));
    void get().loadAll();
  },
  loadAll: async () => {
    if (!usesApi) return;
    const load = async (what: string, run: () => Promise<void>) => {
      try { await run(); } catch (e) { toastError(`Couldn't load ${what}: ${(e as Error).message}`); }
    };
    await load('tasks', loadTasks);  // first: it learns the members everything else names
    await Promise.all([load('the calendar', loadCalendar), load('the budget', loadBudget)]);
  },
}), {
  name: 'forever-b-v2', version: 2,
  partialize: s => withoutApiSlices(Object.fromEntries(Object.entries(s).filter(([k, v]) => typeof v !== 'function' && !READ_ONLY.includes(k)))) as Partial<State>,
  // A copy saved before (or in mock mode) mustn't bring mock rows into api mode.
  merge: (saved, current) => ({ ...current, ...withoutApiSlices(Object.fromEntries(Object.entries((saved ?? {}) as object).filter(([k]) => !READ_ONLY.includes(k)))) }),
}));

// ── Api mode ────────────────────────────────────────────────────────────────

let toastError: (m: string) => void = m => console.warn(m);
/** Where sync and load failures are told (the app's toast). */
export function onApiError(f: (m: string) => void) { toastError = f; sync.onSyncError(f); }

const serverSet = (p: Partial<State>) => sync.fromServer(() => useStore.setState(p));

async function loadTasks() {
  if (sync.busy('tasks')) return;
  const tasks = await tasksApi.loadTasks();
  if (!sync.busy('tasks')) serverSet({ tasks });
}
async function loadCalendar() {
  const [workspace, { functions, runSheets }, events] = await Promise.all([
    calendarApi.loadWorkspace(), calendarApi.loadFunctions(),
    calendarApi.loadEvents(calendarApi.istDay(-CALENDAR_BEFORE), calendarApi.istDay(CALENDAR_AFTER)),
  ]);
  serverSet(sync.busy('events') ? { workspace, functions, runSheets } : { workspace, functions, runSheets, events });
}
async function loadBudget() {
  if (sync.busy('budget')) return;
  const b = await budgetApi.loadBudget();
  if (!sync.busy('budget')) serverSet({ categories: b.categories, columns: b.columns, contributions: b.contributions });
}
const reloadWith = (what: string, run: () => Promise<void>) => () => run().catch(e => toastError(`Couldn't reload ${what}: ${(e as Error).message}`));

if (usesApi) {
  useStore.subscribe((next, prev) => {
    if (sync.applyingServer()) return;
    if (next.tasks !== prev.tasks) sync.tasksChanged(prev.tasks, next.tasks, reloadWith('tasks', loadTasks));
    if (next.events !== prev.events) sync.eventsChanged(prev.events, next.events, reloadWith('the calendar', loadCalendar));
    if (next.categories !== prev.categories) sync.budgetChanged(prev.categories, next.categories, reloadWith('the budget', loadBudget));
    if (next.columns !== prev.columns) sync.columnsChanged(prev.columns, next.columns, reloadWith('the budget', loadBudget));
  });
}

/** Read-only wedding data, current in both modes: use these where the screens read `M.functions` and friends. */
export const live = {
  get workspace() { return useStore.getState().workspace; },
  get functions() { return useStore.getState().functions; },
  get runSheets() { return useStore.getState().runSheets; },
  get contributions() { return useStore.getState().contributions; },
};

/** Guest events (RSVP-able) in order. */
export const guestEvents = () => useStore.getState().functions.filter(f => f.guestEvent);
