import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as M from '@mock';
import type { Task, CalendarEvent, Guest, RSVP, BudgetCategory, BudgetColumn, Vendor, Habit, Goal, JournalEntry, Memory, Decision, ShoppingItem, Board, MemberId, Doc } from '@mock';
import { defaultPermissions } from './data/extra';

export type Theme = 'system' | 'light' | 'dark';
export type Space = 'our' | 'my';
const uid = (p: string) => p + Math.random().toString(36).slice(2, 8);

export interface State {
  theme: Theme; space: Space; onboarded: boolean; onboardingDismissed: boolean;
  tasks: Task[]; snoozed: Record<string, string>;
  events: CalendarEvent[];
  guests: Guest[]; arrived: Record<string, boolean>; rooms: Record<string, string>;
  categories: BudgetCategory[]; columns: BudgetColumn[]; totalOv: Record<string, number>; itemTotals: Record<string, number>; collapsed: Record<string, boolean>;
  paidPayments: string[];
  vendors: Vendor[];
  chalToday: Record<string, boolean>; waterMl: number; chalMode: 'Hard' | 'Steady'; chalLength: number; nudged: boolean;
  habits: Habit[]; goals: Goal[]; journal: JournalEntry[];
  memories: Memory[]; decisions: Decision[]; shopping: ShoppingItem[]; boards: Board[]; reactions: Record<string, 'heart' | 'maybe' | 'no' | undefined>;
  packed: Record<string, boolean>; tripDocs: Record<string, boolean>;
  docs: Doc[]; regDocs: Record<string, boolean>; regSteps: Record<string, boolean>;
  perms: Record<MemberId, Record<string, boolean>>; settings: Record<string, boolean>;
  notifRead: Record<string, boolean>;
  functionsEdit: Record<string, Partial<M.WeddingFunction>>;
  set: (p: Partial<State>) => void;
  patchTask: (id: string, p: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  snoozeTask: (id: string, days?: number) => void;
  addTask: (t: Partial<Task> & { title: string }) => void;
  setRsvp: (gid: string, fn: string, r: RSVP) => void;
  setBudget: (fn: (c: BudgetCategory[]) => BudgetCategory[]) => void;
  reset: () => void;
}

const initial = () => ({
  theme: 'system' as Theme, space: 'our' as Space, onboarded: false, onboardingDismissed: false,
  tasks: structuredClone(M.tasks) as Task[], snoozed: {} as Record<string, string>,
  events: structuredClone(M.calendar) as CalendarEvent[],
  guests: structuredClone(M.guests) as Guest[], arrived: {} as Record<string, boolean>, rooms: {} as Record<string, string>,
  categories: structuredClone(M.budgetCategories) as BudgetCategory[], columns: structuredClone(M.budgetColumns) as BudgetColumn[],
  totalOv: { c1: 63000 } as Record<string, number>, itemTotals: {} as Record<string, number>, collapsed: {} as Record<string, boolean>,
  paidPayments: [] as string[],
  vendors: structuredClone(M.vendors) as Vendor[],
  chalToday: { ...M.challenge.today } as Record<string, boolean>, waterMl: M.challenge.waterMl, chalMode: M.challenge.mode, chalLength: M.challenge.length, nudged: false,
  habits: structuredClone(M.habits) as Habit[], goals: structuredClone(M.goals) as Goal[], journal: structuredClone(M.journal) as JournalEntry[],
  memories: structuredClone(M.memories) as Memory[], decisions: structuredClone(M.decisions) as Decision[], shopping: structuredClone(M.shopping) as ShoppingItem[], boards: structuredClone(M.boards) as Board[],
  reactions: {} as Record<string, 'heart' | 'maybe' | 'no' | undefined>,
  packed: {} as Record<string, boolean>, tripDocs: {} as Record<string, boolean>,
  docs: structuredClone(M.documents) as Doc[], regDocs: {} as Record<string, boolean>, regSteps: {} as Record<string, boolean>,
  perms: structuredClone(defaultPermissions), settings: { digest: true, email: false, quiet: true, privateDefault: true, notify: true } as Record<string, boolean>,
  notifRead: {} as Record<string, boolean>,
  functionsEdit: {} as Record<string, Partial<M.WeddingFunction>>,
});

export const useStore = create<State>()(persist((set, get) => ({
  ...initial(),
  set: p => set(p),
  patchTask: (id, p) => set({ tasks: get().tasks.map(t => (t.id === id ? { ...t, ...p } : t)) }),
  toggleTask: id => set({ tasks: get().tasks.map(t => (t.id === id ? { ...t, status: t.status === 'done' ? 'todo' : 'done' } : t)) }),
  deleteTask: id => set({ tasks: get().tasks.filter(t => t.id !== id) }),
  snoozeTask: (id, days = 1) => set({ tasks: get().tasks.map(t => {
    if (t.id !== id) return t;
    const [y, m, d] = M.workspace.today.split('-').map(Number); const n = new Date(y, m - 1, d + days);
    return { ...t, due: `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}` };
  }) }),
  addTask: t => set({ tasks: [{ id: uid('t'), owners: ['aarav'], due: M.workspace.today, status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: ['Created just now'], visibility: 'shared', ...t }, ...get().tasks] }),
  setRsvp: (gid, fn, r) => set({ guests: get().guests.map(g => (g.id === gid ? { ...g, rsvp: { ...g.rsvp, [fn]: r } } : g)) }),
  setBudget: fn => set({ categories: fn(get().categories) }),
  reset: () => set(initial()),
}), { name: 'forever-b-v1', version: 1 }));

export { uid };
export const newId = uid;
