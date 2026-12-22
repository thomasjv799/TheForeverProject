/** Dates the forms start with, counted from today (`todayISO`: today in India in API mode, the mock's fixed day otherwise). */
import { todayISO } from '@mock';
import { iso, parseISO } from './lib';

export const addDaysISO = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const inDays = (n: number) => addDaysISO(todayISO(), n);

/** A target to work towards: the wedding day, or 90 days on while it's undated or past. */
export const targetDay = (weddingDate: string) => weddingDate > todayISO() ? weddingDate : inDays(90);

/** Days before the wedding a starter task is due, inside the server's range for its bucket. */
const DAYS_BEFORE: Record<string, number> = { '6+ months': 185, '3-6 months': 120, '1-3 months': 45, 'Final month': 14, 'Wedding week': 3 };
/** When a starter task is due: counted back from the wedding, never sooner than a week from today unless the
 * wedding itself is; undefined while the wedding is undated or past. */
export function starterDue(bucket: string, weddingDate: string): string | undefined {
  if (!(weddingDate > todayISO())) return undefined;
  const ideal = addDaysISO(weddingDate, -(DAYS_BEFORE[bucket] ?? 0)), soonest = inDays(7);
  if (ideal >= soonest) return ideal;
  return soonest < weddingDate ? soonest : weddingDate;
}

/** The months a calendar can show: in API mode those whose events are loaded in full
 * (`CALENDAR_BEFORE`/`CALENDAR_AFTER` in store.ts), so an empty month is really empty. */
export const loadedMonths = (before: number, after: number) => ({ min: inDays(30 - before).slice(0, 7), max: inDays(after - 30).slice(0, 7) });
