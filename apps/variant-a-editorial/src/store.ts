import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  tasks as seedTasks, calendar as seedEvents, budgetCategories, budgetColumns, guests as seedGuests,
  vendors as seedVendors, shopping as seedShopping, boards, challenge, habits as seedHabits, journal as seedJournal,
  trip, registration as seedReg, decisions as seedDecisions, notifications as seedNotifs, activity as seedActivity,
  upcomingPayments, goals as seedGoals, homeSpace, documents as seedDocs,
} from '@mock';
import type { Task, CalendarEvent, BudgetCategory, BudgetColumn, Guest, Vendor, ShoppingItem, MemberId, Habit, JournalEntry, Decision, Activity, Goal, Doc, RSVP } from '@mock';
import { defaultPermissions } from './data/extra';

export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);

type Reaction = 'heart' | 'maybe' | 'no';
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
  roomAssign: Record<string, string>;
  vendors: Vendor[];
  shopping: ShoppingItem[];
  reactions: Record<string, Partial<Record<MemberId, Reaction>>>;
  challengeToday: Record<string, boolean>;
  waterMl: number;
  nudged: boolean;
  habits: Habit[];
  goals: Goal[];
  journal: JournalEntry[];
  packing: typeof trip.packing;
  tripDocs: typeof trip.documents;
  regSteps: typeof seedReg.steps;
  regDocs: typeof seedReg.documents;
  decisions: Decision[];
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
  toggleTask: (id: string) => void;
  patchTask: (id: string, p: Partial<Task>) => void;
  addTask: (t: Partial<Task> & { title: string }) => void;
  saveEvent: (e: CalendarEvent) => void;
  deleteEvent: (id: string) => void;
  patchCategory: (id: string, p: Partial<BudgetCategory>) => void;
  patchItem: (cid: string, iid: string, p: { name?: string; amount?: number }) => void;
  patchPayment: (cid: string, iid: string, pid: string, p: { spent?: number; note?: string; source?: string; custom?: Record<string, string> }) => void;
  addItem: (cid: string) => void;
  deleteItem: (cid: string, iid: string) => void;
  addPayment: (cid: string, iid: string) => void;
  addCategory: () => void;
  setRsvp: (gid: string, fid: string, v: RSVP) => void;
  resetAll: () => void;
}

const initial = () => ({
  theme: 'light' as const,
  viewer: 'aarav' as MemberId,
  onboarded: false,
  tasks: seedTasks,
  events: seedEvents,
  categories: budgetCategories,
  columns: budgetColumns,
  paidPayments: {} as Record<string, boolean>,
  guests: seedGuests,
  arrived: {} as Record<string, boolean>,
  roomAssign: {} as Record<string, string>,
  vendors: seedVendors,
  shopping: seedShopping,
  reactions: Object.fromEntries(boards.flatMap(b => b.images.map(i => [i.id, i.reactions]))) as Record<string, Partial<Record<MemberId, Reaction>>>,
  challengeToday: challenge.today,
  waterMl: challenge.waterMl,
  nudged: false,
  habits: seedHabits,
  goals: seedGoals,
  journal: seedJournal,
  packing: trip.packing,
  tripDocs: trip.documents,
  regSteps: seedReg.steps,
  regDocs: seedReg.documents,
  decisions: seedDecisions,
  notifs: seedNotifs,
  activity: seedActivity,
  permissions: defaultPermissions,
  homeSetup: homeSpace.setup,
  docs: seedDocs,
});

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),
      aiOpen: false,
      quickOpen: false,
      searchOpen: false,
      toast: null,
      set: p => set(p),
      say: t => { set({ toast: t }); clearTimeout(toastTimer); toastTimer = setTimeout(() => set({ toast: null }), 2200); },
      toggleTask: id => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, status: t.status === 'done' ? 'todo' : 'done', subtasks: t.subtasks } : t) })),
      patchTask: (id, p) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, ...p } : t) })),
      addTask: t => set(s => ({
        tasks: [{ id: uid('t'), owners: ['aarav'], due: '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: [], visibility: 'shared', ...t }, ...s.tasks],
      })),
      saveEvent: e => set(s => ({ events: s.events.some(x => x.id === e.id) ? s.events.map(x => x.id === e.id ? e : x) : [...s.events, e] })),
      deleteEvent: id => set(s => ({ events: s.events.filter(e => e.id !== id) })),
      patchCategory: (id, p) => set(s => ({ categories: s.categories.map(c => c.id === id ? { ...c, ...p } : c) })),
      patchItem: (cid, iid, p) => set(s => ({ categories: s.categories.map(c => c.id !== cid ? c : { ...c, items: c.items.map(i => i.id === iid ? { ...i, ...p } : i) }) })),
      patchPayment: (cid, iid, pid, p) => set(s => ({ categories: s.categories.map(c => c.id !== cid ? c : { ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: i.payments.map(x => x.id === pid ? { ...x, ...p, custom: p.custom ? { ...x.custom, ...p.custom } : x.custom } : x) }) }) })),
      addItem: cid => set(s => ({ categories: s.categories.map(c => c.id !== cid ? c : { ...c, items: [...c.items, { id: uid('i'), name: 'New item', amount: 0, payments: [] }] }) })),
      deleteItem: (cid, iid) => set(s => ({ categories: s.categories.map(c => c.id !== cid ? c : { ...c, items: c.items.filter(i => i.id !== iid) }) })),
      addPayment: (cid, iid) => set(s => ({ categories: s.categories.map(c => c.id !== cid ? c : { ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: [...i.payments, { id: uid('p'), spent: 0, note: '', source: '', custom: {} }] }) }) })),
      addCategory: () => set(s => ({ categories: [...s.categories, { id: uid('c'), name: 'New category', budget: 0, items: [] }] })),
      setRsvp: (gid, fid, v) => set(s => ({ guests: s.guests.map(g => g.id === gid ? { ...g, rsvp: { ...g.rsvp, [fid]: v } } : g) })),
      resetAll: () => { set({ ...initial() }); },
    }),
    {
      name: 'tfp-variant-a-v1',
      partialize: s => Object.fromEntries(Object.entries(s).filter(([k, v]) => typeof v !== 'function' && !['aiOpen', 'quickOpen', 'searchOpen', 'toast'].includes(k))) as unknown as State,
    },
  ),
);
export { upcomingPayments };
