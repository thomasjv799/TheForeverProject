/**
 * The wedding data Variant C's screens read but never edit: the workspace,
 * functions, calendar, run sheets, contributions, hotels, pickups, the guest
 * headline figures, the challenge's own figures and the reception tables.
 *
 * Each is an ES module binding: the mock's value offline, replaced by the
 * API's once loaded (`setLive`). Screens import these names from here instead
 * of `@mock`, and read them while rendering, never at module scope (a value
 * kept at import time would never change). Layout calls `useLive()` so the
 * screens render again when a load lands.
 */
import { useSyncExternalStore } from 'react';
import * as M from '@mock';
import type { CalendarEvent, Challenge, Contribution, Hotel, MemberId, RSVP, RunSheetItem, Transport, WeddingFunction, Workspace } from '@mock';
import { tables as layout, TABLE_CAP } from './extra';
import { usesApi } from './source';

export type GuestCounts = typeof M.guestSummary;
/** A reception table: where it sits in the hall (`x`, `z`), its number, label and capacity. */
export interface Table { id: string; n: number; x: number; z: number; label: string; cap: number }
/** The trip's extras from the API: who votes, and the other partner's packing as a count. */
export interface TripMeta { voters?: { me: MemberId; partner?: { id: MemberId; short: string } }; partnerPacked?: { packed: number; total: number } }

export let workspace: Workspace = M.workspace;
export let functions: WeddingFunction[] = M.functions;
export let calendar: CalendarEvent[] = M.calendar;
export let runSheets: Record<string, RunSheetItem[]> = M.runSheets;
export let contributions: Contribution[] = M.contributions;
export let hotels: Hotel[] = M.hotels;
export let pickups: Transport[] = M.transport;
export let guestSummary: GuestCounts = M.guestSummary;
export let challenge: Challenge = M.challenge;
export let tables: Table[] = layout.map(t => ({ ...t, cap: TABLE_CAP }));
/** Api mode: household name -> id (seating names households as the guest list does). */
export let householdIds: Record<string, string> = {};
export let tripMeta: TripMeta = {};
/** The signed-in partner (api mode learns it; Thomas in the mock). */
export let me: MemberId = 'thomas';
/** Mock insights describe mock numbers, so api mode shows none until the API has them. */
export const insights = usesApi ? [] : M.insights;
/** The other partner (api mode learns it; Helena in the mock). */
export let partner: MemberId = 'helena';
/** A member's short name, e.g. "Helena". */
export const short = (id: MemberId) => M.members.find(m => m.id === id)?.short ?? id;

export interface Live {
  workspace: Workspace; functions: WeddingFunction[]; calendar: CalendarEvent[]; runSheets: Record<string, RunSheetItem[]>; contributions: Contribution[];
  hotels: Hotel[]; pickups: Transport[]; guestSummary: GuestCounts; challenge: Challenge; tables: Table[]; householdIds: Record<string, string>;
  tripMeta: TripMeta; me: MemberId; partner: MemberId;
}

let version = 0;
const listeners = new Set<() => void>();

/** Replace what a load brought, and render the screens again. */
export function setLive(p: Partial<Live>) {
  if (p.workspace) workspace = p.workspace;
  if (p.functions) functions = p.functions;
  if (p.calendar) calendar = p.calendar;
  if (p.runSheets) runSheets = p.runSheets;
  if (p.contributions) contributions = p.contributions;
  if (p.hotels) hotels = p.hotels;
  if (p.pickups) pickups = p.pickups;
  if (p.guestSummary) guestSummary = p.guestSummary;
  if (p.challenge) challenge = p.challenge;
  if (p.tables) tables = p.tables;
  if (p.householdIds) householdIds = p.householdIds;
  if (p.tripMeta) tripMeta = p.tripMeta;
  if (p.me) me = p.me;
  if (p.partner) partner = p.partner;
  version += 1;
  listeners.forEach(f => f());
}

/** Re-render when live data changes. */
export const useLive = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, () => version);

/** A table where the hall layout puts number `n` (past the twelve drawn slots, a further row). */
export function tableAt(n: number, id: string, label: string, cap: number): Table {
  const slot = layout.find(t => t.n === n);
  return slot ? { ...slot, id, label: label || slot.label, cap } : { id, n, x: ((n - 1) % 4) * 3.4 - 5.1, z: Math.floor((n - 1) / 4) * 3.4 - 1.0, label, cap };
}

/** A function's id by its name (api ids aren't the mock's 'wedding' or 'reception'). */
export const functionId = (name: RegExp, fallback: string) => functions.find(f => name.test(f.name))?.id ?? fallback;

/** A new guest's RSVPs: pending for every function guests are invited to (the mock's three offline, as before). */
export const pendingRsvp = (): Record<string, RSVP> => (usesApi
  ? Object.fromEntries(functions.filter(f => f.guestEvent).map(f => [f.id, 'pending' as RSVP]))
  : { madhuram: 'pending', wedding: 'pending', reception: 'pending' });
