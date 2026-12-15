/**
 * Where Variant B's data comes from: `mock` (the default; works offline, saved
 * in localStorage) or `api` (the Forever API, for every module it covers).
 * Set with VITE_DATA_SOURCE at dev or build time; see README.
 */
import { istDay } from '@data/calendarApi';
import { workspace } from '@mock';

export type DataSource = 'mock' | 'api';

export const dataSource: DataSource = import.meta.env.VITE_DATA_SOURCE === 'api' ? 'api' : 'mock';
export const usesApi = dataSource === 'api';

/** Today as YYYY-MM-DD: the real day in India in api mode (writes are dated with
 * it), the mock's fixed day otherwise so the offline prototype stays the same. */
export const TODAY: string = usesApi ? istDay() : workspace.today;
/** TODAY's [year, month index], where the month calendars open. */
export const TODAY_YM: [number, number] = [Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)) - 1];

const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
/** Whole days from TODAY to iso (negative if past); the mock's daysUntil counts from its fixed day. */
export const daysUntil = (iso: string) => Math.round((day(iso) - day(TODAY)) / 864e5);
/** The urgency bucket, as the mock's, counted from TODAY: <=7 days now, 8-14 soon, later, or past. */
export const urgency = (iso: string): 'past' | 'now' | 'soon' | 'later' => { const d = daysUntil(iso); return d < 0 ? 'past' : d <= 7 ? 'now' : d <= 14 ? 'soon' : 'later'; };
