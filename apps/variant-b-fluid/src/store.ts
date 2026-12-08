import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as M from '@mock';
import type { Task, CalendarEvent, Guest, RSVP, BudgetCategory, BudgetColumn, Vendor, Habit, Goal, JournalEntry, Memory, Decision, ShoppingItem, Board, MemberId, Doc, ChallengeRule, DayLog, GroomingRoutine, Appointment, OutfitPlan, Trip } from '@mock';
import { defaultPermissions } from './data/extra';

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
});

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
  reset: () => set(initial()),
}), { name: 'forever-b-v2', version: 2 }));

/** Guest events (RSVP-able) in order. */
export const guestEvents = M.functions.filter(f => f.guestEvent);
