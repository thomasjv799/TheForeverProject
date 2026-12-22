import { calendar, urgency as urg } from '@mock';
import type { BudgetCategory, CalendarEvent, Goal, WeddingFunction } from '@mock';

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
export const INR = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
export const nextFunction = (functions: WeddingFunction[]) => functions.filter(f => f.status === 'upcoming' && f.date).sort((a, b) => a.date.localeCompare(b.date))[0];

export const catTotals = (c: BudgetCategory) => {
  const allotted = c.items.reduce((s, i) => s + i.amount, 0);
  const spent = c.items.reduce((s, i) => s + i.payments.reduce((a, p) => a + p.spent, 0), 0);
  const flag = c.items.length === 0 ? 'No items yet' : allotted > c.budget ? 'Over-allotted' : allotted === c.budget ? 'Fully allotted' : '';
  return { allotted, spent, left: c.budget - spent, flag };
};
/** Rupees as typed anywhere money is entered: "₹4,50,000", "450000", "4.5L", "4.5 lakh" or "1.2cr".
 * Null when blank (not known yet); NaN when it isn't an amount, so the screen can say so. */
export function rupees(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, '').toLowerCase();
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)(l|lac|lakh|lakhs|cr|crore|crores)?$/.exec(t);
  if (!m) return NaN;
  return Math.round(Number(m[1]) * (m[2]?.startsWith('c') ? 1e7 : m[2] ? 1e5 : 1));
}
/** What to say when `rupees` gives NaN. */
export const NOT_RUPEES = 'Enter an amount in rupees, like 450000 or 4.5L.';
/** "11:00", "11:00 AM" or "6:30 PM" as an <input type=time> value; '' for anything else ("Sunday Mass"). */
export function clockValue(time: string): string {
  const m = /^(\d{1,2}):(\d\d)\s*(AM|PM)?$/i.exec(time.trim());
  if (!m) return '';
  const h = !m[3] ? Number(m[1]) : (Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}
export { calendar };

/** Weight goals, and any goal going down, run from where they started; the rest count from zero. */
export const runsFromStart = (g: Goal) => /^(kgs?|lbs?)$/i.test(g.unit.trim()) || (g.target !== null && (g.start ?? g.current) > g.target);
/** How far along a goal is, 0 to 100, or null when it can't be told. Same rules as the partner's status (docs/data-model.md, "Goal progress"). */
export function goalPct(g: Goal): number | null {
  if (g.target === null) return g.milestones.length ? (g.milestones.filter(m => m.done).length / g.milestones.length) * 100 : null;
  const start = g.start ?? null;
  if (g.current === g.target) return 100;
  if (!runsFromStart(g)) return g.target > 0 ? Math.min(100, Math.max(0, (g.current / g.target) * 100)) : 100;
  if (start === null) return null;
  return start === g.target ? 0 : Math.min(100, Math.max(0, ((g.current - start) / (g.target - start)) * 100));
}

/** "28 Jan" */
export const dayMonth = (d?: string) => d ? parseISO(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
export const hotelShort = (name: string) => name.split(',')[0];
