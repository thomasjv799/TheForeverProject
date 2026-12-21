import { workspace, calendar, urgency as urg, daysUntil } from '@mock';
import type { BudgetCategory, CalendarEvent, WeddingFunction } from '@mock';

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const monthGrid = (year: number, month: number) => {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7)); // Monday first
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
};
export const monthLabel = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
export const eventTone = (e: CalendarEvent) => e.functionId ? 'fn' : urg(e.date);
export const toneColor: Record<string, string> = { now: 'var(--rose)', soon: 'var(--gold)', later: 'var(--sage)', fn: 'var(--helena)', past: 'var(--faint)' };
export const daysToWedding = () => daysUntil(workspace.weddingDate);
export const INR = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
export const nextFunction = (functions: WeddingFunction[]) => functions.filter(f => f.status === 'upcoming' && f.date).sort((a, b) => a.date.localeCompare(b.date))[0];

export const catTotals = (c: BudgetCategory) => {
  const allotted = c.items.reduce((s, i) => s + i.amount, 0);
  const spent = c.items.reduce((s, i) => s + i.payments.reduce((a, p) => a + p.spent, 0), 0);
  const flag = c.items.length === 0 ? 'No items yet' : allotted > c.budget ? 'Over-allotted' : allotted === c.budget ? 'Fully allotted' : '';
  return { allotted, spent, left: c.budget - spent, flag };
};
export const parseMoney = (s: string) => Number(s.replace(/[^0-9.-]/g, '')) || 0;
export { calendar };

/** "28 Jan" */
export const dayMonth = (d?: string) => d ? parseISO(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
export const hotelShort = (name: string) => name.split(',')[0];
/** Today on this device's calendar (not UTC), as an ISO date. */
export const localToday = () => new Date().toLocaleDateString('en-CA');
