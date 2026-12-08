import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  tasks as seedTasks, budgetCategories, budgetColumns, guests as seedGuests, vendors as seedVendors, upcomingPayments, challenge, habits as seedHabits,
  goals as seedGoals, journal as seedJournal, shopping as seedShopping, boards as seedBoards, memories as seedMemories, decisions as seedDecisions, trip, registration,
  type Task, type BudgetCategory, type BudgetColumn, type Guest, type Vendor, type UpcomingPayment, type Habit, type Goal, type JournalEntry,
  type ShoppingItem, type Board, type Memory, type Decision, type MemberId,
} from '@mock';
import { extraGuests, initialSeating } from './data/extra';

type Layout = 'editorial' | 'command' | 'couple';
export type QuickKind = 'task' | 'expense' | 'guest' | 'note' | 'memory' | null;
const uid = (p = 'id') => p + Math.random().toString(36).slice(2, 8);

const initialRooms: Record<string, string> = {};
[...seedGuests, ...extraGuests].forEach(g => { if (g.room) initialRooms[g.id] = g.room; });

export interface Note { id: string; text: string; date: string }
export interface Expense { id: string; amount: number; category: string; note: string }

interface S {
  // ui (persisted)
  theme: 'light' | 'dark'; dashLayout: Layout; collapsed: boolean; onboarded: boolean;
  // ui (transient)
  cmdk: boolean; help: boolean; ai: boolean; quick: QuickKind; more: boolean; bell: boolean; newMenu: boolean;
  setUI: (p: Partial<Pick<S, 'cmdk' | 'help' | 'ai' | 'quick' | 'more' | 'bell' | 'newMenu'>>) => void;
  setTheme: (t: 'light' | 'dark') => void; setLayout: (l: Layout) => void; toggleCollapsed: () => void; setOnboarded: (b: boolean) => void;
  // data
  tasks: Task[]; setTasks: (f: (t: Task[]) => Task[]) => void;
  updateTask: (id: string, p: Partial<Task>, activity?: string) => void;
  addTask: (t: Partial<Task> & { title: string }) => Task;
  budget: { categories: BudgetCategory[]; columns: BudgetColumn[] }; setBudget: (f: (b: S['budget']) => S['budget']) => void;
  paidUpcoming: Record<string, boolean>; markPaid: (id: string, v: boolean) => void; upcoming: UpcomingPayment[];
  guests: Guest[]; setGuests: (f: (g: Guest[]) => Guest[]) => void;
  roomAssign: Record<string, string>; setRoom: (gid: string, room: string | null) => void;
  seat: Record<string, string>; setSeat: (hid: string, table: string | null) => void;
  arrived: Record<string, boolean>; toggleArrived: (id: string) => void;
  transport: Record<string, 'assigned' | 'en route' | 'unassigned'>; setTransport: (id: string, s: 'assigned' | 'en route' | 'unassigned') => void;
  vendors: Vendor[]; setVendorStatus: (id: string, s: Vendor['status']) => void;
  coordinatorPreview: boolean; setPreview: (b: boolean) => void;
  checks: Record<string, boolean>; water: number; setCheck: (id: string, v: boolean) => void; setWater: (n: number) => void; nudged: boolean; setNudged: (b: boolean) => void;
  challengeSetup: { name: string; len: number; mode: 'Hard' | 'Steady' } | null; setChallengeSetup: (c: S['challengeSetup']) => void;
  habits: Habit[]; toggleHabit: (id: string, i: number) => void;
  goals: Goal[]; bumpGoal: (id: string) => void;
  journal: JournalEntry[]; addJournal: (text: string) => void;
  shopping: ShoppingItem[]; setShopping: (f: (s: ShoppingItem[]) => ShoppingItem[]) => void;
  boards: Board[]; react: (bid: string, iid: string, r: 'heart' | 'maybe' | 'no') => void;
  memories: Memory[]; addMemory: (m: Omit<Memory, 'id'>) => void;
  decisions: Decision[]; addDecision: (d: Omit<Decision, 'id'>) => void;
  packing: typeof trip.packing; togglePack: (k: 'mine' | 'partner' | 'shared', i: number) => void;
  tripDocs: boolean[]; toggleTripDoc: (i: number) => void;
  regSteps: boolean[]; regDocs: boolean[]; toggleReg: (k: 'steps' | 'docs', i: number) => void;
  docVisibility: Record<string, 'private' | 'shared'>;
  notes: Note[]; addNote: (t: string) => void; expenses: Expense[]; addExpense: (e: Omit<Expense, 'id'>) => void;
  notifRead: boolean; setNotifRead: (b: boolean) => void;
  perms: Record<string, Record<string, boolean>>; setPerm: (m: string, k: string, v: boolean) => void;
  resetData: () => void;
}

const initialData = () => ({
  tasks: seedTasks.map(t => ({ ...t })), budget: { categories: JSON.parse(JSON.stringify(budgetCategories)) as BudgetCategory[], columns: JSON.parse(JSON.stringify(budgetColumns)) as BudgetColumn[] },
  paidUpcoming: {} as Record<string, boolean>, guests: [...seedGuests, ...extraGuests], roomAssign: { ...initialRooms }, seat: { ...initialSeating }, arrived: {} as Record<string, boolean>,
  transport: {} as S['transport'], vendors: seedVendors.map(v => ({ ...v })), coordinatorPreview: false, checks: { ...challenge.today }, water: challenge.waterMl, nudged: false,
  challengeSetup: null, habits: seedHabits.map(h => ({ ...h, week: [...h.week] })), goals: seedGoals.map(g => ({ ...g })), journal: [...seedJournal], shopping: [...seedShopping], boards: JSON.parse(JSON.stringify(seedBoards)) as Board[],
  memories: [...seedMemories], decisions: [...seedDecisions], packing: JSON.parse(JSON.stringify(trip.packing)) as typeof trip.packing, tripDocs: trip.documents.map(d => d.done),
  regSteps: registration.steps.map(s => s.done), regDocs: registration.documents.map(d => d.uploaded), docVisibility: {} as Record<string, 'private' | 'shared'>, notes: [] as Note[], expenses: [] as Expense[], notifRead: false,
  perms: {
    sushma: { Guests: true, Budget: false, Tasks: false, Vendors: false, Events: false },
    kabir: { Guests: false, Budget: false, Tasks: true, Vendors: false, Events: true },
  } as Record<string, Record<string, boolean>>,
});

export const useStore = create<S>()(persist((set) => ({
  theme: 'light', dashLayout: 'editorial', collapsed: false, onboarded: false,
  cmdk: false, help: false, ai: false, quick: null, more: false, bell: false, newMenu: false,
  setUI: p => set(p as Partial<S>),
  setTheme: theme => set({ theme }), setLayout: dashLayout => set({ dashLayout }), toggleCollapsed: () => set(s => ({ collapsed: !s.collapsed })), setOnboarded: onboarded => set({ onboarded }),
  ...initialData(), upcoming: upcomingPayments,
  setTasks: f => set(s => ({ tasks: f(s.tasks) })),
  updateTask: (id, p, activity) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, ...p, activity: activity ? [activity, ...t.activity] : t.activity } : t) })),
  addTask: base => { const t: Task = { id: uid('t'), owners: ['aarav'], due: '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: ['Aarav created this task'], visibility: 'shared', ...base }; set(s => ({ tasks: [t, ...s.tasks] })); return t; },
  setBudget: f => set(s => ({ budget: f(s.budget) })),
  markPaid: (id, v) => set(s => ({ paidUpcoming: { ...s.paidUpcoming, [id]: v } })),
  setGuests: f => set(s => ({ guests: f(s.guests) })),
  setRoom: (gid, room) => set(s => { const r = { ...s.roomAssign }; if (room) r[gid] = room; else delete r[gid]; return { roomAssign: r }; }),
  setSeat: (hid, table) => set(s => { const r = { ...s.seat }; if (table) r[hid] = table; else delete r[hid]; return { seat: r }; }),
  toggleArrived: id => set(s => ({ arrived: { ...s.arrived, [id]: !s.arrived[id] } })),
  setTransport: (id, st) => set(s => ({ transport: { ...s.transport, [id]: st } })),
  setVendorStatus: (id, status) => set(s => ({ vendors: s.vendors.map(v => v.id === id ? { ...v, status } : v) })),
  setPreview: coordinatorPreview => set({ coordinatorPreview }),
  setCheck: (id, v) => set(s => ({ checks: { ...s.checks, [id]: v } })), setWater: water => set({ water }), setNudged: nudged => set({ nudged }),
  setChallengeSetup: challengeSetup => set({ challengeSetup }),
  toggleHabit: (id, i) => set(s => ({ habits: s.habits.map(h => h.id === id ? { ...h, week: h.week.map((w, j) => j === i ? !w : w) } : h) })),
  bumpGoal: id => set(s => ({ goals: s.goals.map(g => g.id === id ? { ...g, current: Math.min(g.target, g.unit === 'kg' ? +(g.current - 0.4).toFixed(1) : g.unit === '₹' ? g.current + 20000 : g.current + 1) } : g) })),
  addJournal: text => set(s => ({ journal: [{ id: uid('j'), owner: 'aarav' as MemberId, date: '2026-12-08', text }, ...s.journal] })),
  setShopping: f => set(s => ({ shopping: f(s.shopping) })),
  react: (bid, iid, r) => set(s => ({ boards: s.boards.map(b => b.id !== bid ? b : { ...b, images: b.images.map(im => im.id !== iid ? im : { ...im, reactions: { ...im.reactions, aarav: im.reactions.aarav === r ? undefined : r } }) }) })),
  addMemory: m => set(s => ({ memories: [...s.memories, { ...m, id: uid('mm') }] })),
  addDecision: d => set(s => ({ decisions: [{ ...d, id: uid('dc') }, ...s.decisions] })),
  togglePack: (k, i) => set(s => ({ packing: { ...s.packing, [k]: s.packing[k].map((p, j) => j === i ? { ...p, packed: !p.packed } : p) } })),
  toggleTripDoc: i => set(s => ({ tripDocs: s.tripDocs.map((d, j) => j === i ? !d : d) })),
  toggleReg: (k, i) => set(s => k === 'steps' ? { regSteps: s.regSteps.map((d, j) => j === i ? !d : d) } : { regDocs: s.regDocs.map((d, j) => j === i ? !d : d) }),
  addNote: text => set(s => ({ notes: [{ id: uid('n'), text, date: '2026-12-08' }, ...s.notes] })),
  addExpense: e => set(s => ({ expenses: [{ ...e, id: uid('e') }, ...s.expenses] })),
  setNotifRead: notifRead => set({ notifRead }),
  setPerm: (m, k, v) => set(s => ({ perms: { ...s.perms, [m]: { ...s.perms[m], [k]: v } } })),
  resetData: () => set({ ...initialData() }),
}), {
  name: 'forever-studio-v1',
  partialize: s => { const { cmdk, help, ai, quick, more, bell, newMenu, setUI, ...rest } = s; void cmdk; void help; void ai; void quick; void more; void bell; void newMenu; void setUI; return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<S>; },
}));

export { uid };
