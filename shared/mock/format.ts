// Formatting helpers shared by all variants.
import { workspace, members } from './data';
import type { MemberId } from './types';

/** ₹ with Indian grouping: 995000 -> "₹9,95,000". */
export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
/** Compact lakh form: 995000 -> "₹9.95L". */
export const lakh = (n: number) => n >= 100000 ? '₹' + (n / 100000).toFixed(n % 100000 ? 2 : 0).replace(/\.?0+$/, '') + 'L' : inr(n);

const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
let clock = () => workspace.today;
/** Makes every date helper here count from `now()` instead of the mock's fixed today (Variant A's API mode). */
export const setToday = (now: () => string) => { clock = now; };
/** Today as an ISO date: the mock's fixed one unless `setToday` changed it. */
export const todayISO = () => clock();
export const today = () => parse(todayISO());
/** Whole days from today to iso (negative if past). */
export const daysUntil = (iso: string) => Math.round((parse(iso).getTime() - today().getTime()) / 864e5);
/** "14 Feb 2027" */
export const fmtDate = (iso: string) => parse(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "Sat 12 Dec" */
export const fmtShort = (iso: string) => parse(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
/** Urgency bucket used across variants: <=7 days now, 8-14 soon, later, or past. */
export const urgency = (iso: string): 'past' | 'now' | 'soon' | 'later' => { const d = daysUntil(iso); return d < 0 ? 'past' : d <= 7 ? 'now' : d <= 14 ? 'soon' : 'later'; };
export const member = (id: MemberId | string) => members.find(m => m.id === id);
