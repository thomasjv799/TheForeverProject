/**
 * Guests and RSVPs through the API (#11), in the mock's Guest shape. A guest
 * names its household by name; this module finds that household by name and
 * side, or makes it. Rooms and pickups travel on the guest (#12).
 */
import { must, type Schemas } from '@api/client';
import type { Guest, RSVP } from '@mock';
import { api } from './apiBase';

export type GuestSummary = Schemas['GuestSummary'];
export type ImportJob = Schemas['ImportJob'];
export type ImportAction = 'create' | 'merge' | 'skip';

export function guestFromApi(g: Schemas['Guest']): Guest {
  return {
    id: g.id, name: g.name ?? '', household: g.household ?? '', headcount: g.headcount ?? 1, side: g.side ?? 'friends',
    relation: g.relation ?? '', parish: g.parish ?? '', city: g.city ?? '', tags: g.tags ?? [], diet: g.diet ?? 'Non-veg',
    allergies: g.allergies ?? '', phone: g.phone ?? '', notes: g.notes ?? '',
    rsvp: (g.rsvp ?? {}) as Record<string, RSVP>,
    accommodation: g.accommodation?.needed ? { ...g.accommodation, needed: true } : { needed: false },
    pickup: g.pickup?.needed && g.pickup.mode ? { ...g.pickup, needed: true, mode: g.pickup.mode, time: g.pickup.time ?? undefined } : { needed: false },
  };
}

/** The room and pickup as the API takes them: `nights` is the mock's free text. */
function stayFields(a: Guest['accommodation']): Schemas['Accommodation'] {
  if (!a.needed) return { needed: false };
  const { nights: _nights, ...rest } = a;
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '')) as Schemas['Accommodation'];
}
const pickupFields = (p: Guest['pickup']): Schemas['Pickup'] =>
  (p.needed ? Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '')) : { needed: false }) as Schemas['Pickup'];

export const loadGuests = async () => (await must(api.GET('/guests'))).map(guestFromApi);
export const loadSummary = () => must(api.GET('/guests/summary'));

/** The household of this name and side, made if it isn't there. */
async function householdId(name: string, side: Guest['side']): Promise<string> {
  const homes = await must(api.GET('/households', { params: { query: { side } } }));
  const found = homes.find(h => (h.name ?? '').trim().toLowerCase() === name.trim().toLowerCase());
  return found?.id ?? (await must(api.POST('/households', { body: { name: name.trim(), side } }))).id;
}

type GuestBody = Schemas['GuestInput'];

/** The guest's editable fields as the API takes them; only guest functions take RSVPs. */
function guestFields(g: Guest, guestFunctions: Set<string>): GuestBody {
  return {
    name: g.name, headcount: g.headcount, relation: g.relation, parish: g.parish ?? '', city: g.city, phone: g.phone,
    tags: g.tags, diet: g.diet, allergies: g.allergies ?? '', notes: g.notes ?? '',
    rsvp: Object.fromEntries(Object.entries(g.rsvp).filter(([f]) => guestFunctions.has(f))),
    accommodation: stayFields(g.accommodation), pickup: pickupFields(g.pickup),
  };
}

/** What changed since `before`, so a save never writes a value nobody set
 * (a new guest: everything but empty text). */
function changes(g: Guest, before: Guest | undefined, guestFunctions: Set<string>): GuestBody {
  const now = guestFields(g, guestFunctions);
  const was = before ? guestFields(before, guestFunctions) : undefined;
  return Object.fromEntries(Object.entries(now).filter(([k, v]) =>
    was ? JSON.stringify(v) !== JSON.stringify(was[k as keyof GuestBody]) : v !== '')) as GuestBody;
}

/** Create or update; `before` is the guest as last loaded (undefined for a new one). */
export async function saveGuest(g: Guest, before: Guest | undefined, guestFunctions: Set<string>): Promise<Guest> {
  const moved = !before || before.household !== g.household || before.side !== g.side;
  const home = moved ? { householdId: await householdId(g.household, g.side) } : {};
  const body = changes(g, before, guestFunctions);
  const saved = before
    ? await must(api.PATCH('/guests/{guestId}', { params: { path: { guestId: g.id } }, body: { ...body, ...home } }))
    : await must(api.POST('/guests', { body: { ...body, name: g.name, householdId: home.householdId! } }));
  if (before && moved) await dropIfEmpty(before.household, before.side);
  return guestFromApi(saved);
}

/** Households here are only names on guests: one left with nobody in it goes. */
async function dropIfEmpty(name: string, side: Guest['side']) {
  const homes = await must(api.GET('/households', { params: { query: { side } } }));
  const old = homes.find(h => (h.name ?? '').trim().toLowerCase() === name.trim().toLowerCase());
  if (old && (old.guestIds ?? []).length === 0) await must(api.DELETE('/households/{householdId}', { params: { path: { householdId: old.id } } }));
}

export async function setTags(id: string, tags: string[]): Promise<Guest> {
  return guestFromApi(await must(api.PATCH('/guests/{guestId}', { params: { path: { guestId: id } }, body: { tags } })));
}

export async function deleteGuest(id: string) {
  await must(api.DELETE('/guests/{guestId}', { params: { path: { guestId: id } } }));
}

export async function setRsvp(guestId: string, functionId: string, rsvp: RSVP): Promise<Guest> {
  return guestFromApi(await must(api.PUT('/guests/{guestId}/rsvp/{functionId}', { params: { path: { guestId, functionId } }, body: { rsvp } })));
}

export async function startImport(csv: string): Promise<ImportJob> {
  return must(api.POST('/guests/import', {
    body: csv as never, bodySerializer: (b: unknown) => b as string, headers: { 'Content-Type': 'text/csv' },
  }));
}

export async function commitImport(jobId: string, decisions: { row: number; action: ImportAction }[]) {
  return must(api.POST('/guests/import/{jobId}/commit', { params: { path: { jobId } }, body: { decisions } }));
}

export async function discardImport(jobId: string) {
  await must(api.DELETE('/guests/import/{jobId}', { params: { path: { jobId } } }));
}
