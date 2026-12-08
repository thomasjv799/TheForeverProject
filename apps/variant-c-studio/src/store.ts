import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  tasks as seedTasks, budgetCategories, budgetColumns, guests as seedGuests, vendors as seedVendors, upcomingPayments, challenge, habits as seedHabits,
  goals as seedGoals, journal as seedJournal, shopping as seedShopping, boards as seedBoards, memories as seedMemories, decisions as seedDecisions, trip, registration,
  documents as seedDocs, grooming, workspace,
  type Task, type BudgetCategory, type BudgetColumn, type Guest, type Vendor, type UpcomingPayment, type Habit, type Goal, type JournalEntry, type ShoppingItem, type Board,
  type Memory, type Decision, type Doc, type GroomingRoutine, type Appointment, type OutfitPlan, type ResearchItem, type Trip, type ChallengeRule, type DayLog, type Challenge,
} from '@mock';
import { extraGuests, initialSeating } from './data/extra';
import { done } from './hooks';

type Layout = 'editorial' | 'command' | 'couple';
export type QuickKind = 'task' | 'expense' | 'guest' | 'note' | 'memory' | 'decision' | 'vendor' | 'shopping' | 'research' | null;
export const uid = (p = 'id') => p + Math.random().toString(36).slice(2, 8);
export const TODAY = workspace.today;

export interface Note { id: string; text: string; date: string }
export interface Expense { id: string; amount: number; category: string; note: string }

/** Every list the UI can add to, edit and delete from. Items always carry an `id`. */
export interface Lists {
  tasks: Task[]; guests: Guest[]; vendors: Vendor[]; shopping: ShoppingItem[]; memories: Memory[]; decisions: Decision[]; docs: Doc[]; habits: Habit[]; goals: Goal[];
  routines: GroomingRoutine[]; appointments: Appointment[]; outfits: OutfitPlan[]; research: ResearchItem[]; tripDays: Trip['days']; journal: JournalEntry[];
}
export type ListKey = keyof Lists;
type Item<K extends ListKey> = Lists[K][number];
type Packing = Trip['packing'];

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
  transport: Record<string, 'assigned' | 'en route' | 'unassigned'>; setTransport: (id: string, s: 'assigned' | 'en route' | 'unassigned') => void;
  coordinatorPreview: boolean; setPreview: (b: boolean) => void;
  ch: ChallengeState; setMode: (m: Challenge['mode']) => void; setCheck: (ruleId: string, v: boolean) => void; setWater: (ml: number) => void; setDayNote: (date: string, note: string) => void;
  addRule: (label: string) => void; editRule: (id: string, p: Partial<ChallengeRule>) => void; removeRule: (id: string) => void; restoreRule: (r: ChallengeRule, index: number) => void;
  setWeekPhoto: (week: number, url: string) => void; setNudged: (b: boolean) => void;
  boards: Board[]; react: (bid: string, iid: string, r: 'heart' | 'maybe' | 'no') => void;
  trip: { destination: string; decided: boolean; from: string; to: string; budget: number; booked: number }; setTrip: (p: Partial<S['trip']>) => void;
  packing: Packing; setPacking: (f: (p: Packing) => Packing) => void;
  tripDocs: { name: string; done: boolean }[]; setTripDocs: (f: (d: S['tripDocs']) => S['tripDocs']) => void;
  regSteps: boolean[]; regDocs: boolean[]; toggleReg: (k: 'steps' | 'docs', i: number) => void;
  notes: Note[]; addNote: (t: string) => void; expenses: Expense[]; addExpense: (e: Omit<Expense, 'id'>) => void;
  notifRead: boolean; setNotifRead: (b: boolean) => void;
  perms: Record<string, Record<string, boolean>>; setPerm: (m: string, k: string, v: boolean) => void;
  resetData: () => void;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const initialData = () => ({
  tasks: clone(seedTasks), guests: clone([...seedGuests, ...extraGuests]), vendors: clone(seedVendors), shopping: clone(seedShopping), memories: clone(seedMemories), decisions: clone(seedDecisions),
  docs: clone(seedDocs), habits: clone(seedHabits), goals: clone(seedGoals), routines: clone(grooming.routines), appointments: clone(grooming.appointments), outfits: clone(grooming.outfits),
  research: clone(trip.research), tripDays: clone(trip.days), journal: clone(seedJournal),
  budget: { categories: clone(budgetCategories), columns: clone(budgetColumns) }, paidUpcoming: {} as Record<string, boolean>, seat: { ...initialSeating }, arrived: {} as Record<string, boolean>,
  transport: {} as S['transport'], coordinatorPreview: false,
  ch: { mode: challenge.mode, rules: clone(challenge.rules), log: clone(challenge.log), weekly: clone(challenge.weeklyPhotos), nudged: false } as ChallengeState,
  boards: clone(seedBoards), trip: { destination: trip.destination, decided: trip.decided, from: trip.from, to: trip.to, budget: trip.budget, booked: trip.booked },
  packing: clone(trip.packing), tripDocs: clone(trip.documents), regSteps: registration.steps.map(s => s.done), regDocs: registration.documents.map(d => d.uploaded),
  notes: [] as Note[], expenses: [] as Expense[], notifRead: false,
  perms: { amma: { Guests: true, Budget: false, Tasks: false, Vendors: false, Events: false }, jerin: { Guests: false, Budget: false, Tasks: true, Vendors: false, Events: true } } as Record<string, Record<string, boolean>>,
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
  addTask: base => { const t: Task = { id: uid('t'), owners: ['thomas'], due: '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: ['Thomas created this task'], visibility: 'shared', ...base }; set(s => ({ tasks: [t, ...s.tasks] })); return t; },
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
  react: (bid, iid, r) => set(s => ({ boards: s.boards.map(b => b.id !== bid ? b : { ...b, images: b.images.map(im => im.id !== iid ? im : { ...im, reactions: { ...im.reactions, thomas: im.reactions.thomas === r ? undefined : r } }) }) })),
  setTrip: p => set(s => ({ trip: { ...s.trip, ...p } })),
  setPacking: f => set(s => ({ packing: f(s.packing) })),
  setTripDocs: f => set(s => ({ tripDocs: f(s.tripDocs) })),
  toggleReg: (k, i) => set(s => k === 'steps' ? { regSteps: s.regSteps.map((d, j) => j === i ? !d : d) } : { regDocs: s.regDocs.map((d, j) => j === i ? !d : d) }),
  addNote: text => set(s => ({ notes: [{ id: uid('n'), text, date: TODAY }, ...s.notes] })),
  addExpense: e => set(s => ({ expenses: [{ ...e, id: uid('e') }, ...s.expenses] })),
  setNotifRead: notifRead => set({ notifRead }),
  setPerm: (m, k, v) => set(s => ({ perms: { ...s.perms, [m]: { ...s.perms[m], [k]: v } } })),
  resetData: () => set({ ...initialData() }),
}), {
  name: 'forever-studio-v2', version: 2,
  partialize: s => { const { cmdk, help, ai, quick, more, bell, newMenu, ...rest } = s; void cmdk; void help; void ai; void quick; void more; void bell; void newMenu; return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<S>; },
}));
