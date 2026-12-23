import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  tasks as seedTasks, budgetCategories, budgetColumns, guests as seedGuests, vendors as seedVendors, upcomingPayments, challenge, habits as seedHabits,
  goals as seedGoals, journal as seedJournal, shopping as seedShopping, boards as seedBoards, memories as seedMemories, decisions as seedDecisions, trip, registration,
  documents as seedDocs, grooming, calendar as seedCalendar,
  type Task, type BudgetCategory, type BudgetColumn, type Guest, type Vendor, type UpcomingPayment, type Habit, type Goal, type JournalEntry, type ShoppingItem, type Board,
  type Memory, type Decision, type Doc, type GroomingRoutine, type Appointment, type OutfitPlan, type ResearchItem, type Trip, type ChallengeRule, type DayLog, type Challenge, type Transport, type CalendarEvent,
} from '@mock';
import { extraGuests, initialSeating } from './data/extra';
import { done } from './hooks';
import { usesApi, TODAY } from './data/source';
import * as live from './data/live';
import * as sync from '@data/sync';
import { slug } from '@data/apiBase';
import * as tasksApi from '@data/tasksApi';
import * as calendarApi from '@data/calendarApi';
import * as budgetApi from '@data/budgetApi';
import * as guestsApi from '@data/guestsApi';
import * as logisticsApi from '@data/logisticsApi';
import * as seatingApi from '@data/seatingApi';
import * as vendorsApi from '@data/vendorsApi';
import * as documentsApi from '@data/documentsApi';
import * as shoppingApi from '@data/shoppingApi';
import * as myspaceApi from '@data/myspaceApi';
import * as journeyApi from '@data/journeyApi';

type Layout = 'editorial' | 'command' | 'couple';
export type QuickKind = 'task' | 'expense' | 'guest' | 'note' | 'memory' | 'decision' | 'vendor' | 'shopping' | 'research' | null;
export const uid = (p = 'id') => p + Math.random().toString(36).slice(2, 8);
export { TODAY };

export interface Note { id: string; text: string; date: string }
export interface Expense { id: string; amount: number; category: string; note: string }

/** Every list the UI can add to, edit and delete from. Items always carry an `id`. */
export interface Lists {
  tasks: Task[]; guests: Guest[]; vendors: Vendor[]; shopping: ShoppingItem[]; memories: Memory[]; decisions: Decision[]; docs: Doc[]; habits: Habit[]; goals: Goal[];
  routines: GroomingRoutine[]; appointments: Appointment[]; outfits: OutfitPlan[]; research: ResearchItem[]; tripDays: Trip['days']; journal: JournalEntry[];
  /** Appointments and functions on the calendar (functions themselves aren't edited here). */
  calendar: CalendarEvent[];
}
export type ListKey = keyof Lists;
type Item<K extends ListKey> = Lists[K][number];
type Packing = Record<keyof Trip['packing'], { id?: string; item: string; packed: boolean }[]>;
export type TripDoc = { id?: string; name: string; done: boolean; file?: { name: string; url: string } };

export interface ChallengeState { mode: Challenge['mode']; rules: ChallengeRule[]; log: DayLog[]; weekly: Challenge['weeklyPhotos']; nudged: boolean }

interface S extends Lists {
  theme: 'light' | 'dark'; dashLayout: Layout; collapsed: boolean; onboarded: boolean;
  cmdk: boolean; help: boolean; ai: boolean; quick: QuickKind; more: boolean; bell: boolean; newMenu: boolean;
  setUI: (p: Partial<Pick<S, 'cmdk' | 'help' | 'ai' | 'quick' | 'more' | 'bell' | 'newMenu'>>) => void;
  setTheme: (t: 'light' | 'dark') => void; setLayout: (l: Layout) => void; toggleCollapsed: () => void; setOnboarded: (b: boolean) => void;
  // generic CRUD
  upsert: <K extends ListKey>(k: K, item: Item<K>, atStart?: boolean) => void;
  patch: <K extends ListKey>(k: K, id: string, p: Partial<Item<K>>) => void;
  remove: <K extends ListKey>(k: K, id: string, label?: string, silent?: boolean) => void;
  updateTask: (id: string, p: Partial<Task>, activity?: string) => void;
  addTask: (t: Partial<Task> & { title: string }) => Task;
  budget: { categories: BudgetCategory[]; columns: BudgetColumn[] }; setBudget: (f: (b: S['budget']) => S['budget']) => void;
  paidUpcoming: Record<string, boolean>; markPaid: (id: string, v: boolean) => void; upcoming: UpcomingPayment[];
  seat: Record<string, string>; setSeat: (household: string, table: string | null) => void;
  arrived: Record<string, boolean>; toggleArrived: (id: string) => void;
  transport: Record<string, Transport['status']>; setTransport: (id: string, s: Transport['status']) => void;
  coordinatorPreview: boolean; setPreview: (b: boolean) => void;
  ch: ChallengeState; setMode: (m: Challenge['mode']) => void; setCheck: (ruleId: string, v: boolean) => void; setWater: (ml: number) => void; setDayNote: (date: string, note: string) => void;
  addRule: (label: string) => void; editRule: (id: string, p: Partial<ChallengeRule>) => void; removeRule: (id: string) => void; restoreRule: (r: ChallengeRule, index: number) => void;
  setWeekPhoto: (week: number, url: string) => void; setNudged: (b: boolean) => void;
  boards: Board[]; react: (bid: string, iid: string, r: 'heart' | 'maybe' | 'no') => void;
  trip: { destination: string; decided: boolean; from: string; to: string; budget: number; booked: number }; setTrip: (p: Partial<S['trip']>) => void;
  packing: Packing; setPacking: (f: (p: Packing) => Packing) => void;
  tripDocs: TripDoc[]; setTripDocs: (f: (d: S['tripDocs']) => S['tripDocs']) => void;
  regSteps: boolean[]; regDocs: boolean[]; toggleReg: (k: 'steps' | 'docs', i: number) => void;
  notes: Note[]; addNote: (t: string) => void; expenses: Expense[]; addExpense: (e: Omit<Expense, 'id'>) => void;
  notifRead: boolean; setNotifRead: (b: boolean) => void;
  perms: Record<string, Record<string, boolean>>; setPerm: (m: string, k: string, v: boolean) => void;
  resetData: () => void;
  /** Api mode: read every API-backed list from the server. */
  loadAll: () => Promise<void>;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const EMPTY_CH: ChallengeState = { mode: 'Flexible', rules: [], log: [], weekly: [], nudged: false };
/** In api mode these start empty and come from the server (never from the mock, never from this browser). */
const apiEmpty = () => ({
  tasks: [] as Task[], guests: [] as Guest[], vendors: [] as Vendor[], shopping: [] as ShoppingItem[], memories: [] as Memory[], docs: [] as Doc[],
  habits: [] as Habit[], goals: [] as Goal[], routines: [] as GroomingRoutine[], appointments: [] as Appointment[], journal: [] as JournalEntry[],
  research: [] as ResearchItem[], tripDays: [] as Trip['days'], calendar: [] as CalendarEvent[], budget: { categories: [] as BudgetCategory[], columns: [] as BudgetColumn[] },
  seat: {} as Record<string, string>, arrived: {} as Record<string, boolean>, transport: {} as Record<string, Transport['status']>,
  ch: { ...EMPTY_CH, rules: [], log: [], weekly: [] } as ChallengeState,
  trip: { destination: '', decided: false, from: '', to: '', budget: 0, booked: 0 }, packing: { mine: [], partner: [], shared: [] } as Packing, tripDocs: [] as TripDoc[],
});
/** Lists that come from the API in api mode: never saved in this browser then. */
const API_SLICES = Object.keys(apiEmpty());
/** `p` less the lists the API owns (in api mode; in mock mode, all of `p`). */
function withoutApiSlices<T extends object>(p: T): Partial<T> {
  return usesApi ? Object.fromEntries(Object.entries(p).filter(([k]) => !API_SLICES.includes(k))) as Partial<T> : p;
}
const initialData = () => ({
  tasks: clone(seedTasks), guests: clone([...seedGuests, ...extraGuests]), vendors: clone(seedVendors), shopping: clone(seedShopping), memories: clone(seedMemories), decisions: clone(seedDecisions),
  docs: clone(seedDocs), habits: clone(seedHabits), goals: clone(seedGoals), routines: clone(grooming.routines), appointments: clone(grooming.appointments), outfits: clone(grooming.outfits),
  research: clone(trip.research), tripDays: clone(trip.days), journal: clone(seedJournal), calendar: clone(seedCalendar),
  budget: { categories: clone(budgetCategories), columns: clone(budgetColumns) }, paidUpcoming: {} as Record<string, boolean>, seat: { ...initialSeating }, arrived: {} as Record<string, boolean>,
  transport: {} as S['transport'], coordinatorPreview: false,
  ch: { mode: challenge.mode, rules: clone(challenge.rules), log: clone(challenge.log), weekly: clone(challenge.weeklyPhotos), nudged: false } as ChallengeState,
  boards: clone(seedBoards), trip: { destination: trip.destination, decided: trip.decided, from: trip.from, to: trip.to, budget: trip.budget, booked: trip.booked },
  packing: clone(trip.packing), tripDocs: clone(trip.documents), regSteps: registration.steps.map(s => s.done), regDocs: registration.documents.map(d => d.uploaded),
  notes: [] as Note[], expenses: [] as Expense[], notifRead: false,
  perms: { susan: { Guests: true, Budget: false, Tasks: false, Vendors: false, Events: false }, nevin: { Guests: false, Budget: false, Tasks: true, Vendors: false, Events: true } } as Record<string, Record<string, boolean>>,
  ...(usesApi ? apiEmpty() : {}),
});

const todayIdx = (log: DayLog[]) => log.findIndex(l => l.status === 'today');

export const useStore = create<S>()(persist((set, get) => ({
  theme: 'light', dashLayout: 'editorial', collapsed: false, onboarded: false,
  cmdk: false, help: false, ai: false, quick: null, more: false, bell: false, newMenu: false,
  setUI: p => set(p as Partial<S>),
  setTheme: theme => set({ theme }), setLayout: dashLayout => set({ dashLayout }), toggleCollapsed: () => set(s => ({ collapsed: !s.collapsed })), setOnboarded: onboarded => set({ onboarded }),
  ...initialData(), upcoming: upcomingPayments,
  upsert: (k, item, atStart) => set(s => { const list = s[k] as { id: string }[]; const i = list.findIndex(x => x.id === (item as { id: string }).id); const next = i >= 0 ? list.map((x, j) => (j === i ? item : x)) : atStart ? [item, ...list] : [...list, item]; return { [k]: next } as Partial<S>; }),
  patch: (k, id, p) => set(s => ({ [k]: (s[k] as { id: string }[]).map(x => (x.id === id ? { ...x, ...p } : x)) }) as Partial<S>),
  remove: (k, id, label, silent) => {
    const list = get()[k] as { id: string }[]; const idx = list.findIndex(x => x.id === id); if (idx < 0) return; const item = list[idx];
    set({ [k]: list.filter(x => x.id !== id) } as Partial<S>);
    if (silent) return;
    done(label ? `${label} deleted` : 'Deleted', () => set(s => { const cur = s[k] as { id: string }[]; if (cur.some(x => x.id === id)) return {}; const n = [...cur]; n.splice(Math.min(idx, n.length), 0, item); return { [k]: n } as Partial<S>; }));
  },
  updateTask: (id, p, activity) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, ...p, activity: activity ? [activity, ...t.activity] : t.activity } : t) })),
  addTask: base => { const t: Task = { id: uid('t'), owners: [live.me], due: usesApi ? TODAY : '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: [`${live.short(live.me)} created this task`], visibility: 'shared', ...base }; set(s => ({ tasks: [t, ...s.tasks] })); return t; },
  setBudget: f => set(s => ({ budget: f(s.budget) })),
  markPaid: (id, v) => set(s => ({ paidUpcoming: { ...s.paidUpcoming, [id]: v } })),
  setSeat: (hid, table) => set(s => { const r = { ...s.seat }; if (table) r[hid] = table; else delete r[hid]; return { seat: r }; }),
  toggleArrived: id => set(s => ({ arrived: { ...s.arrived, [id]: !s.arrived[id] } })),
  setTransport: (id, st) => set(s => ({ transport: { ...s.transport, [id]: st } })),
  setPreview: coordinatorPreview => set({ coordinatorPreview }),
  setMode: mode => set(s => ({ ch: { ...s.ch, mode } })),
  setCheck: (ruleId, v) => set(s => { const i = todayIdx(s.ch.log); if (i < 0) return {}; const log = s.ch.log.map((l, j) => j === i ? { ...l, done: { ...l.done, [ruleId]: v } } : l); return { ch: { ...s.ch, log } }; }),
  setWater: ml => set(s => { const i = todayIdx(s.ch.log); if (i < 0) return {}; const log = s.ch.log.map((l, j) => j === i ? { ...l, waterMl: Math.max(0, Math.min(6000, ml)) } : l); return { ch: { ...s.ch, log } }; }),
  setDayNote: (date, note) => set(s => ({ ch: { ...s.ch, log: s.ch.log.map(l => l.date === date && l.status === 'today' ? { ...l, note } : l) } })),
  addRule: label => set(s => ({ ch: { ...s.ch, rules: [...s.ch.rules, { id: uid('r'), label, detail: '', kind: 'check', mandatory: false }] } })),
  editRule: (id, p) => set(s => ({ ch: { ...s.ch, rules: s.ch.rules.map(r => r.id === id && !r.mandatory ? { ...r, ...p } : r) } })),
  removeRule: id => set(s => ({ ch: { ...s.ch, rules: s.ch.rules.filter(r => r.id !== id || r.mandatory) } })),
  restoreRule: (r, index) => set(s => { const n = [...s.ch.rules]; n.splice(index, 0, r); return { ch: { ...s.ch, rules: n } }; }),
  setWeekPhoto: (week, url) => set(s => ({ ch: { ...s.ch, weekly: s.ch.weekly.map(w => w.week === week ? { ...w, url, uploaded: true } : w) } })),
  setNudged: nudged => set(s => ({ ch: { ...s.ch, nudged } })),
  react: (bid, iid, r) => set(s => ({ boards: s.boards.map(b => b.id !== bid ? b : { ...b, images: b.images.map(im => im.id !== iid ? im : { ...im, reactions: { ...im.reactions, joel: im.reactions.joel === r ? undefined : r } }) }) })),
  setTrip: p => set(s => ({ trip: { ...s.trip, ...p } })),
  setPacking: f => set(s => ({ packing: f(s.packing) })),
  setTripDocs: f => set(s => ({ tripDocs: f(s.tripDocs) })),
  toggleReg: (k, i) => set(s => k === 'steps' ? { regSteps: s.regSteps.map((d, j) => j === i ? !d : d) } : { regDocs: s.regDocs.map((d, j) => j === i ? !d : d) }),
  addNote: text => set(s => ({ notes: [{ id: uid('n'), text, date: TODAY }, ...s.notes] })),
  addExpense: e => set(s => ({ expenses: [{ ...e, id: uid('e') }, ...s.expenses] })),
  setNotifRead: notifRead => set({ notifRead }),
  setPerm: (m, k, v) => set(s => ({ perms: { ...s.perms, [m]: { ...s.perms[m], [k]: v } } })),
  // In api mode, never reset what's on the server: put the rest back and reload the API's.
  resetData: () => {
    if (!usesApi) { set({ ...initialData() }); return; }
    sync.fromServer(() => set(withoutApiSlices(initialData())));
    void get().loadAll();
  },
  loadAll: async () => {
    if (!usesApi) return;
    const load = async (what: string, run: () => Promise<void>) => {
      try { await run(); } catch (e) { toastError(`Couldn't load ${what}: ${(e as Error).message}`); }
    };
    await load('tasks', loadTasks);  // first: it learns the members everything else names
    await load('the calendar', loadCalendar);  // then the functions guests RSVP to
    await Promise.all([load('the budget', loadBudget), load('guests', loadGuests), load('vendors', loadVendors), load('documents', loadDocs), load('shopping', loadShopping),
      load('My space', loadMySpace), load('Our Journey', loadMemories), load('the honeymoon', loadTrip)]);
  },
}), {
  name: 'forever-studio-v2', version: 3, // 3: the demo couple is Joel & Tara
  migrate: () => ({}) as Partial<S>,  // saved demo data from before starts again
  partialize: s => { const { cmdk, help, ai, quick, more, bell, newMenu, ...rest } = s; void cmdk; void help; void ai; void quick; void more; void bell; void newMenu; return withoutApiSlices(Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function'))) as Partial<S>; },
  // A copy saved before (or in mock mode) mustn't bring mock rows into api mode.
  merge: (saved, current) => ({ ...current, ...withoutApiSlices((saved ?? {}) as object) }),
}));

// ── Api mode ────────────────────────────────────────────────────────────────

let toastError: (m: string) => void = m => console.warn(m);
/** Where sync and load failures are told (the app's toast). */
export function onApiError(f: (m: string) => void) { toastError = f; sync.onSyncError(f); }

const serverSet = (p: Partial<S>) => sync.fromServer(() => useStore.setState(p));
/** The calendar loads this many days either side of today, as Variants A and B do. */
const CALENDAR_BEFORE = 60, CALENDAR_AFTER = 300;

async function loadTasks() {
  if (sync.busy('tasks')) return;
  const tasks = await tasksApi.loadTasks();
  if (!sync.busy('tasks')) serverSet({ tasks });
}
async function loadCalendar() {
  const [workspace, { functions, runSheets }, calendar] = await Promise.all([
    calendarApi.loadWorkspace(), calendarApi.loadFunctions(),
    calendarApi.loadEvents(calendarApi.istDay(-CALENDAR_BEFORE), calendarApi.istDay(CALENDAR_AFTER)),
  ]);
  live.setLive({ workspace, functions, runSheets });
  if (!sync.busy('events')) serverSet({ calendar });
}
async function loadBudget() {
  if (sync.busy('budget')) return;
  const b = await budgetApi.loadBudget();
  if (sync.busy('budget')) return;
  live.setLive({ contributions: b.contributions });
  serverSet({ budget: { categories: b.categories, columns: b.columns } });
}
async function loadGuests() {
  if (sync.busy('guests')) return;
  const [guests, summary, hotels, pickups, tables, households] = await Promise.all([
    guestsApi.loadGuests(), guestsApi.loadSummary(), logisticsApi.loadHotels(), logisticsApi.loadTransport(), seatingApi.loadTables(), seatingApi.loadHouseholds(),
  ]);
  if (sync.busy('guests')) return;
  live.setLive({
    hotels, pickups,
    guestSummary: { ...live.guestSummary, invited: summary.invited, confirmed: summary.confirmed, declined: summary.declined, pending: summary.pending },
    tables: tables.map(t => live.tableAt(t.number ?? 0, t.id, t.label ?? "", t.capacity ?? 1)).sort((a, b) => a.n - b.n),
    householdIds: Object.fromEntries(households.map(h => [h.name ?? '', h.id])),
  });
  serverSet({
    guests,
    seat: Object.fromEntries(households.filter(h => h.tableId).map(h => [h.name ?? '', h.tableId!])),
    transport: Object.fromEntries(pickups.map(t => [t.guestId, t.status])),
  });
}
async function loadVendors() {
  if (sync.busy('vendors')) return;
  const vendors = await vendorsApi.loadVendors();
  if (!sync.busy('vendors')) serverSet({ vendors });
}
async function loadDocs() {
  if (sync.busy('docs')) return;
  const docs = await documentsApi.loadDocuments();
  if (!sync.busy('docs')) serverSet({ docs });
}
async function loadShopping() {
  if (sync.busy('shopping')) return;
  const shopping = await shoppingApi.loadShopping();
  if (!sync.busy('shopping')) serverSet({ shopping });
}
async function loadMySpace() {
  if (sync.busy('myspace')) return;
  const [c, goals, habits, journal, partner] = await Promise.all([
    myspaceApi.loadChallenge(), myspaceApi.loadGoals(), myspaceApi.loadHabits(), myspaceApi.loadJournal(),
    myspaceApi.loadPartnerStatus().catch(() => null),
  ]);
  // Who is signed in, and the other partner, by the screens' names (not assumed to be Joel and Tara).
  const me = slug(c.owner), other = partner ? slug(partner.memberId) : me === 'tara' ? 'joel' : 'tara';
  const grooming = await myspaceApi.loadGrooming(me);
  if (sync.busy('myspace')) return;
  const pc = partner?.challenge;
  const rules = c.rules.map(myspaceApi.ruleFromApi), log = c.log.map(myspaceApi.dayFromApi);
  const weekly = c.weeklyPhotos.map(w => ({ week: w.week, date: w.date, uploaded: w.uploaded, url: w.file?.url })) as Challenge['weeklyPhotos'];
  live.setLive({
    me, partner: other,
    challenge: {
      ...live.challenge, owner: me, name: c.name ?? '', day: c.day, length: c.length ?? 0, startDate: c.startDate ?? '', endDate: c.endDate, graceLeft: c.graceLeft,
      streak: c.streak, best: c.best, restarts: c.restarts, waterTargetMl: c.waterTargetMl, mode: c.mode ?? 'Flexible', rules, log, weeklyPhotos: weekly,
      partnerSummary: { member: other, done: pc?.doneToday ?? 0, total: pc?.totalToday ?? 0 },
    },
  });
  serverSet({
    ch: { mode: c.mode ?? 'Flexible', rules, log, weekly, nudged: useStore.getState().ch.nudged },
    routines: grooming.routines, appointments: grooming.appointments, goals, habits, journal,
  });
}
async function loadMemories() {
  if (sync.busy('journey')) return;
  const memories = await journeyApi.loadMemories();
  if (!sync.busy('journey')) serverSet({ memories });
}
async function loadTrip() {
  if (sync.busy('trip')) return;
  const t = await journeyApi.loadTrip();
  if (sync.busy('trip')) return;
  live.setLive({ tripMeta: { voters: t.voters, partnerPacked: t.partnerPacked } });
  serverSet({
    trip: { destination: t.destination, decided: t.decided, from: t.from, to: t.to, budget: t.budget, booked: t.booked },
    research: t.research, tripDays: t.days, packing: t.packing, tripDocs: t.documents,
  });
}

/** The honeymoon as the shared sync sees it: C keeps its parts in separate lists. */
const tripOf = (s: S): journeyApi.TripX => ({
  ...s.trip, research: s.research, days: s.tripDays, packing: s.packing, documents: s.tripDocs,
  voters: live.tripMeta.voters, partnerPacked: live.tripMeta.partnerPacked,
});
/** Pickup statuses as the shared sync sees them: the API's pickups, with what the board changed. */
const pickupsOf = (status: S['transport']): Transport[] => live.pickups.map(t => ({ ...t, status: status[t.guestId] ?? t.status }));
/** Functions guests are invited to: only these take RSVPs. */
const guestFunctionIds = () => new Set(live.functions.filter(f => f.guestEvent).map(f => f.id));
const reloadWith = (what: string, run: () => Promise<void>) => () => run().catch(e => toastError(`Couldn't reload ${what}: ${(e as Error).message}`));

/** Seat changes, by household name (as the screens group guests) and table id. */
function seatChanged(prev: S['seat'], next: S['seat'], reload: () => Promise<void>) {
  for (const name of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (prev[name] === next[name]) continue;
    const id = live.householdIds[name];
    if (!id) { toastError(`Couldn't seat ${name}: not a household on the server yet`); continue; }
    sync.enqueue('guests', () => seatingApi.seat(id, next[name] ?? null), reload);
  }
}

if (usesApi) {
  useStore.subscribe((next, prev) => {
    if (sync.applyingServer()) return;
    if (next.calendar !== prev.calendar) sync.eventsChanged(prev.calendar, next.calendar, reloadWith('the calendar', loadCalendar));
    if (next.tasks !== prev.tasks) sync.tasksChanged(prev.tasks, next.tasks, reloadWith('tasks', loadTasks));
    if (next.budget.categories !== prev.budget.categories) sync.budgetChanged(prev.budget.categories, next.budget.categories, reloadWith('the budget', loadBudget));
    if (next.budget.columns !== prev.budget.columns) sync.columnsChanged(prev.budget.columns, next.budget.columns, reloadWith('the budget', loadBudget));
    const guests = reloadWith('guests', loadGuests);
    if (next.guests !== prev.guests) sync.guestsChanged(prev.guests, next.guests, guestFunctionIds, guests);
    if (next.seat !== prev.seat) seatChanged(prev.seat, next.seat, guests);
    if (next.transport !== prev.transport) sync.transportChanged(pickupsOf(prev.transport), pickupsOf(next.transport), guests);
    if (next.vendors !== prev.vendors) sync.vendorsChanged(prev.vendors, next.vendors, reloadWith('vendors', loadVendors));
    if (next.docs !== prev.docs) sync.docsChanged(prev.docs, next.docs, reloadWith('documents', loadDocs));
    if (next.shopping !== prev.shopping) sync.shoppingChanged(prev.shopping, next.shopping, reloadWith('shopping', loadShopping));
    const my = reloadWith('My space', loadMySpace);
    if (next.ch.rules !== prev.ch.rules) sync.chalRulesChanged(prev.ch.rules, next.ch.rules, my);
    if (next.ch.log !== prev.ch.log) sync.chalLogChanged(prev.ch.log, next.ch.log, my);
    if (next.ch.mode !== prev.ch.mode) sync.chalModeChanged(next.ch.mode, my);
    if (next.ch.weekly !== prev.ch.weekly) sync.weeklyPhotosChanged(prev.ch.weekly, next.ch.weekly, my);
    if (next.routines !== prev.routines) sync.groomingChanged('routines', prev.routines, next.routines, my);
    if (next.appointments !== prev.appointments) sync.groomingChanged('appointments', prev.appointments, next.appointments, my);
    if (next.habits !== prev.habits) sync.habitsChanged(prev.habits, next.habits, my);
    if (next.goals !== prev.goals) sync.goalsChanged(prev.goals, next.goals, my);
    if (next.journal !== prev.journal) sync.journalChanged(prev.journal, next.journal, my);
    if (next.memories !== prev.memories) sync.memoriesChanged(prev.memories, next.memories, reloadWith('Our Journey', loadMemories));
    if (next.trip !== prev.trip || next.research !== prev.research || next.tripDays !== prev.tripDays || next.packing !== prev.packing || next.tripDocs !== prev.tripDocs) {
      sync.tripChanged(tripOf(prev), tripOf(next), reloadWith('the honeymoon', loadTrip));
    }
  });
}

/** An instalment due to a vendor, as the Budget and Dashboard list them. */
export interface DuePayment { id: string; vendorId?: string; vendor: string; instalment: string; amount: number; due: string; paid: boolean }
/** Upcoming vendor instalments: the vendors' own schedules in api mode (as Variants A and B), the mock's list otherwise. */
export function useDuePayments(): { list: DuePayment[]; markPaid: (p: DuePayment, paid: boolean) => void } {
  const vendors = useStore(s => s.vendors); const upcoming = useStore(s => s.upcoming); const paidUpcoming = useStore(s => s.paidUpcoming);
  const list: DuePayment[] = usesApi
    ? vendors.flatMap(v => (v.payments ?? []).filter(p => !p.paidOn || p.paidOn >= TODAY).map(p => ({
        id: p.id, vendorId: v.id, vendor: v.name, instalment: p.instalment ?? 'Instalment', amount: p.amount, due: p.due, paid: !!p.paidOn,
      }))).sort((a, b) => a.due.localeCompare(b.due))
    : upcoming.map(p => ({ ...p, paid: !!paidUpcoming[p.id] }));
  const markPaid = (p: DuePayment, paid: boolean) => {
    const st = useStore.getState();
    if (!p.vendorId) { st.markPaid(p.id, paid); return; }
    const v = st.vendors.find(x => x.id === p.vendorId);
    if (v) st.upsert('vendors', { ...v, payments: (v.payments ?? []).map(x => (x.id === p.id ? { ...x, paidOn: paid ? TODAY : null } : x)) });
  };
  return { list, markPaid };
}
