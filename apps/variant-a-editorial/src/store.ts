import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  tasks as seedTasks, calendar as seedEvents, budgetCategories, budgetColumns, guests as seedGuests,
  vendors as seedVendors, shopping as seedShopping, boards, challenge, habits as seedHabits, journal as seedJournal,
  trip as seedTrip, registration as seedReg, decisions as seedDecisions, notifications as seedNotifs, activity as seedActivity,
  upcomingPayments, goals as seedGoals, homeSpace, documents as seedDocs, grooming as seedGrooming, memories as seedMemories,
} from '@mock';
import type {
  Task, CalendarEvent, BudgetCategory, BudgetColumn, Guest, Vendor, ShoppingItem, MemberId, Habit, JournalEntry, Decision, Activity, Goal, Doc,
  RSVP, ChallengeRule, DayLog, GroomingRoutine, Appointment, OutfitPlan, Memory, Trip, ResearchItem, Board,
} from '@mock';
import { defaultPermissions } from './data/extra';

export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);

type Reaction = 'heart' | 'maybe' | 'no';
export interface ChallengeState {
  mode: 'Flexible' | 'Steady' | 'Hard';
  rules: ChallengeRule[];
  log: DayLog[];
  weeklyPhotos: { week: number; date: string; url?: string; uploaded: boolean }[];
}
export interface GroomingState { routines: GroomingRoutine[]; appointments: Appointment[]; outfits: OutfitPlan[] }

/** Keys of list slices that hold `{ id }` items and can use the generic upsert/remove actions. */
export type ListKey = 'tasks' | 'events' | 'guests' | 'vendors' | 'shopping' | 'habits' | 'goals' | 'journal' | 'decisions' | 'memories' | 'docs';
type ListItem<K extends ListKey> = State[K] extends (infer U)[] ? U : never;

export interface State {
  theme: 'light' | 'dark';
  viewer: MemberId;
  onboarded: boolean;
  tasks: Task[];
  events: CalendarEvent[];
  categories: BudgetCategory[];
  columns: BudgetColumn[];
  paidPayments: Record<string, boolean>;
  guests: Guest[];
  arrived: Record<string, boolean>;
  carAssign: Record<string, { car: string; driver: string }>;
  vendors: Vendor[];
  shopping: ShoppingItem[];
  reactions: Record<string, Partial<Record<MemberId, Reaction>>>;
  boards: Board[];
  chal: ChallengeState;
  nudged: boolean;
  habits: Habit[];
  goals: Goal[];
  journal: JournalEntry[];
  grooming: GroomingState;
  decisions: Decision[];
  memories: Memory[];
  trip: Trip;
  regSteps: typeof seedReg.steps;
  regDocs: typeof seedReg.documents;
  notifs: typeof seedNotifs;
  activity: Activity[];
  permissions: Record<MemberId, Record<string, boolean>>;
  homeSetup: typeof homeSpace.setup;
  docs: Doc[];
  // ui (not persisted)
  aiOpen: boolean;
  quickOpen: boolean;
  searchOpen: boolean;
  toast: string | null;
  // actions
  set: (p: Partial<State>) => void;
  say: (t: string) => void;
  upsert: <K extends ListKey>(k: K, item: ListItem<K>) => void;
  remove: (k: ListKey, id: string) => void;
  toggleTask: (id: string) => void;
  patchTask: (id: string, p: Partial<Task>) => void;
  addTask: (t: Partial<Task> & { title: string }) => void;
  saveEvent: (e: CalendarEvent) => void;
  deleteEvent: (id: string) => void;
  patchCategory: (id: string, p: Partial<BudgetCategory>) => void;
  deleteCategory: (id: string) => void;
  patchItem: (cid: string, iid: string, p: { name?: string; amount?: number }) => void;
  patchPayment: (cid: string, iid: string, pid: string, p: { spent?: number; note?: string; source?: string; custom?: Record<string, string> }) => void;
  addItem: (cid: string) => string;
  deleteItem: (cid: string, iid: string) => void;
  addPayment: (cid: string, iid: string, p?: { spent?: number; note?: string; source?: string; custom?: Record<string, string> }) => string;
  addCategory: () => void;
  setRsvp: (gid: string, fid: string, v: RSVP) => void;
  // challenge
  setChallengeMode: (m: ChallengeState['mode']) => void;
  addRule: (label: string, detail: string) => void;
  patchRule: (id: string, p: Partial<ChallengeRule>) => void;
  removeRule: (id: string) => void;
  patchDay: (date: string, p: Partial<DayLog>) => void;
  setWeeklyPhoto: (week: number, url: string | undefined) => void;
  // grooming
  upsertGrooming: <K extends keyof GroomingState>(k: K, item: GroomingState[K][number]) => void;
  removeGrooming: (k: keyof GroomingState, id: string) => void;
  // honeymoon
  patchTrip: (p: Partial<Trip>) => void;
  upsertResearch: (r: ResearchItem) => void;
  removeResearch: (id: string) => void;
  vote: (id: string, who: MemberId, dir: 'up' | 'down') => void;
  resetAll: () => void;
}

const seedChallenge = (): ChallengeState => ({ mode: challenge.mode, rules: challenge.rules, log: challenge.log, weeklyPhotos: challenge.weeklyPhotos });

const initial = () => ({
  theme: 'light' as const,
  viewer: 'thomas' as MemberId,
  onboarded: false,
  tasks: seedTasks,
  events: seedEvents,
  categories: budgetCategories,
  columns: budgetColumns,
  paidPayments: {} as Record<string, boolean>,
  guests: seedGuests,
  arrived: {} as Record<string, boolean>,
  carAssign: {} as Record<string, { car: string; driver: string }>,
  vendors: seedVendors,
  shopping: seedShopping,
  reactions: Object.fromEntries(boards.flatMap(b => b.images.map(i => [i.id, i.reactions]))) as Record<string, Partial<Record<MemberId, Reaction>>>,
  boards,
  chal: seedChallenge(),
  nudged: false,
  habits: seedHabits,
  goals: seedGoals,
  journal: seedJournal,
  grooming: { routines: seedGrooming.routines, appointments: seedGrooming.appointments, outfits: seedGrooming.outfits } as GroomingState,
  decisions: seedDecisions,
  memories: seedMemories,
  trip: seedTrip,
  regSteps: seedReg.steps,
  regDocs: seedReg.documents,
  notifs: seedNotifs,
  activity: seedActivity,
  permissions: defaultPermissions,
  homeSetup: homeSpace.setup,
  docs: seedDocs,
});

let toastTimer: ReturnType<typeof setTimeout> | undefined;
const mapCat = (s: State, cid: string, f: (c: BudgetCategory) => BudgetCategory) => ({ categories: s.categories.map(c => c.id === cid ? f(c) : c) });

/** Persist key and version. Bumped from v1 (previous data shape): old saved state is dropped on load. */
export const PERSIST_KEY = 'tfp-variant-a-v2';
try { localStorage.removeItem('tfp-variant-a-v1'); } catch { /* storage unavailable */ }

/** localStorage that never throws (quota) and never saves in-memory blob: URLs. */
const safeStorage = createJSONStorage<Partial<State>>(() => ({
  getItem: k => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* quota exceeded: keep working in memory */ } },
  removeItem: k => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
}), { replacer: (_k, v) => (typeof v === 'string' && v.startsWith('blob:') ? undefined : v) });

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),
      aiOpen: false,
      quickOpen: false,
      searchOpen: false,
      toast: null,
      set: p => set(p),
      say: t => { set({ toast: t }); clearTimeout(toastTimer); toastTimer = setTimeout(() => set({ toast: null }), 2600); },
      upsert: (k, item) => set(s => {
        const list = s[k] as unknown as { id: string }[]; const it = item as unknown as { id: string };
        return { [k]: list.some(x => x.id === it.id) ? list.map(x => x.id === it.id ? it : x) : [...list, it] } as Partial<State>;
      }),
      remove: (k, id) => set(s => ({ [k]: (s[k] as unknown as { id: string }[]).filter(x => x.id !== id) }) as Partial<State>),
      toggleTask: id => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, status: t.status === 'done' ? 'todo' : 'done' } : t) })),
      patchTask: (id, p) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, ...p } : t) })),
      addTask: t => set(s => ({
        tasks: [{ id: uid('t'), owners: ['thomas'], due: '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: [], visibility: 'shared', ...t }, ...s.tasks],
      })),
      saveEvent: e => set(s => ({ events: s.events.some(x => x.id === e.id) ? s.events.map(x => x.id === e.id ? e : x) : [...s.events, e] })),
      deleteEvent: id => set(s => ({ events: s.events.filter(e => e.id !== id) })),
      patchCategory: (id, p) => set(s => mapCat(s, id, c => ({ ...c, ...p }))),
      deleteCategory: id => set(s => ({ categories: s.categories.filter(c => c.id !== id) })),
      patchItem: (cid, iid, p) => set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id === iid ? { ...i, ...p } : i) }))),
      patchPayment: (cid, iid, pid, p) => set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: i.payments.map(x => x.id === pid ? { ...x, ...p, custom: p.custom ? { ...x.custom, ...p.custom } : x.custom } : x) }) }))),
      addItem: cid => { const id = uid('i'); set(s => mapCat(s, cid, c => ({ ...c, items: [...c.items, { id, name: 'New item', amount: 0, payments: [] }] }))); return id; },
      deleteItem: (cid, iid) => set(s => mapCat(s, cid, c => ({ ...c, items: c.items.filter(i => i.id !== iid) }))),
      addPayment: (cid, iid, p = {}) => { const id = uid('p'); set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: [...i.payments, { id, spent: 0, note: '', source: '', custom: {}, ...p }] }) }))); return id; },
      addCategory: () => set(s => ({ categories: [...s.categories, { id: uid('c'), name: 'New category', budget: 0, items: [] }] })),
      setRsvp: (gid, fid, v) => set(s => ({ guests: s.guests.map(g => g.id === gid ? { ...g, rsvp: { ...g.rsvp, [fid]: v } } : g) })),
      setChallengeMode: m => set(s => ({ chal: { ...s.chal, mode: m } })),
      addRule: (label, detail) => set(s => ({ chal: { ...s.chal, rules: [...s.chal.rules, { id: uid('r'), label, detail, kind: 'check', mandatory: false }] } })),
      patchRule: (id, p) => set(s => ({ chal: { ...s.chal, rules: s.chal.rules.map(r => r.id === id && !r.mandatory ? { ...r, ...p, mandatory: false } : r) } })),
      removeRule: id => set(s => ({ chal: { ...s.chal, rules: s.chal.rules.filter(r => r.id !== id || r.mandatory) } })),
      patchDay: (date, p) => set(s => ({ chal: { ...s.chal, log: s.chal.log.map(d => d.date === date ? { ...d, ...p } : d) } })),
      setWeeklyPhoto: (week, url) => set(s => ({ chal: { ...s.chal, weeklyPhotos: s.chal.weeklyPhotos.map(w => w.week === week ? { ...w, url, uploaded: !!url } : w) } })),
      upsertGrooming: (k, item) => set(s => {
        const list = s.grooming[k] as unknown as { id: string }[]; const it = item as unknown as { id: string };
        return { grooming: { ...s.grooming, [k]: list.some(x => x.id === it.id) ? list.map(x => x.id === it.id ? it : x) : [...list, it] } };
      }),
      removeGrooming: (k, id) => set(s => ({ grooming: { ...s.grooming, [k]: (s.grooming[k] as unknown as { id: string }[]).filter(x => x.id !== id) } })),
      patchTrip: p => set(s => ({ trip: { ...s.trip, ...p } })),
      upsertResearch: r => set(s => ({ trip: { ...s.trip, research: s.trip.research.some(x => x.id === r.id) ? s.trip.research.map(x => x.id === r.id ? r : x) : [...s.trip.research, r] } })),
      removeResearch: id => set(s => ({ trip: { ...s.trip, research: s.trip.research.filter(x => x.id !== id) } })),
      vote: (id, who, dir) => set(s => ({ trip: { ...s.trip, research: s.trip.research.map(r => r.id !== id ? r : { ...r, votes: { ...r.votes, [who]: r.votes[who] === dir ? undefined : dir } }) } })),
      resetAll: () => { set({ ...initial() }); void get; },
    }),
    {
      name: PERSIST_KEY,
      version: 2,
      storage: safeStorage,
      migrate: () => ({}) as Partial<State>,
      partialize: s => Object.fromEntries(Object.entries(s).filter(([k, v]) => typeof v !== 'function' && !['aiOpen', 'quickOpen', 'searchOpen', 'toast'].includes(k))) as Partial<State>,
    },
  ),
);
export { upcomingPayments };
