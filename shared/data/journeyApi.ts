/**
 * Our Journey and the honeymoon through the API (#16), in the mock's Memory and
 * Trip shapes. Memory dates show as "Mar 2022" and travel as "2022-03"; packing
 * items and travel documents carry their API ids, and the other partner's
 * personal packing list arrives as packed/total only.
 */
import { must, type Schemas } from '@api/client';
import type { Memory, MemberId, ResearchItem, Trip } from '@mock';
import { api, slug } from './apiBase';
import { isLocal, upload, uploadFromUrl } from './filesApi';

export type PackList = 'mine' | 'partner' | 'shared';
export type PackItem = { id?: string; item: string; packed: boolean };
export type TripDoc = { id?: string; name: string; done: boolean; file?: { name: string; url: string } };
/** The mock's Trip, plus what the API adds: ids on packing items and travel
 * documents, the other partner's personal list as packed/total (api mode; their
 * items stay empty), and who is voting. */
export type TripX = Omit<Trip, 'packing' | 'documents'> & {
  packing: Record<PackList, PackItem[]>;
  documents: TripDoc[];
  partnerPacked?: { packed: number; total: number };
  /** The signed-in partner and the other one, by the screens' member names (api mode). */
  voters?: { me: MemberId; partner?: { id: MemberId; short: string } };
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2022", "2022-03" or "2022-03-12" as "2022", "Mar 2022" or "12 Mar 2022". */
export function showMemoryDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!m) return y;
  const month = MONTHS[Number(m) - 1];
  return d ? `${Number(d)} ${month} ${y}` : `${month} ${y}`;
}

/** What someone typed ("Mar 2022", "12 March 2022", "2022", or ISO) as the API's date; null if it isn't one. */
export function memoryDate(typed: string): string | null {
  const date = readMemoryDate(typed.trim());
  if (!date) return null;
  const [y, m = '01', d = '01'] = date.split('-');
  const real = new Date(`${y}-${m}-${d}T00:00:00Z`);  // "31 Feb 2022" rolls over or isn't a date
  return !Number.isNaN(real.getTime()) && real.getUTCDate() === Number(d) ? date : null;
}
export const NOT_MEMORY_DATE = 'Write the date like Mar 2022, 12 Mar 2022 or 2022';
function readMemoryDate(t: string): string | null {
  if (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(t)) return t;
  const m = /^(?:(\d{1,2})\s+)?([A-Za-z]{3,})\.?\s+(\d{4})$/.exec(t);
  if (!m) return null;
  const month = MONTHS.findIndex(x => m[2].toLowerCase().startsWith(x.toLowerCase())) + 1;
  if (!month) return null;
  const mm = String(month).padStart(2, '0');
  return m[1] ? `${m[3]}-${mm}-${m[1].padStart(2, '0')}` : `${m[3]}-${mm}`;
}

// ── Memories ────────────────────────────────────────────────────────────────

const memoryFromApi = (m: Schemas['Memory']): Memory => ({
  id: m.id, title: m.title ?? '', date: showMemoryDate(m.date ?? ''), place: m.place ?? '', story: m.story ?? '',
  tint: m.tint ?? '#EFE4D8', photo: m.photo?.url,
});

export const loadMemories = async () => (await must(api.GET('/memories'))).map(memoryFromApi);

export async function saveMemory(m: Memory, before: Memory | undefined): Promise<Memory> {
  const date = memoryDate(m.date);
  if (!date) throw new Error(NOT_MEMORY_DATE);
  const body: Schemas['MemoryInput'] = { title: m.title, date, place: m.place, story: m.story, tint: m.tint };
  if (m.photo !== before?.photo) {
    if (!m.photo) body.photoFileId = null;
    else if (isLocal(m.photo)) body.photoFileId = (await uploadFromUrl(m.photo, `${m.title || 'memory'}.jpg`)).id;
  }
  const saved = before
    ? await must(api.PATCH('/memories/{memoryId}', { params: { path: { memoryId: m.id } }, body }))
    : await must(api.POST('/memories', { body: { ...body, title: m.title, date } }));
  return memoryFromApi(saved);
}

export const deleteMemory = (id: string) => must(api.DELETE('/memories/{memoryId}', { params: { path: { memoryId: id } } }));

// ── The trip ────────────────────────────────────────────────────────────────

const researchFromApi = (r: Schemas['ResearchItem']): ResearchItem => ({
  id: r.id, title: r.title ?? '', kind: r.kind ?? 'other', link: r.link ?? undefined, notes: r.notes ?? '', price: r.price ?? undefined, status: r.status ?? 'idea',
  votes: Object.fromEntries(Object.entries(r.votes).map(([who, v]) => [slug(who), v])),
});

const packFromApi = (p: Schemas['PackingItem']): PackItem => ({ id: p.id, item: p.item ?? '', packed: p.packed ?? false });

export async function loadTrip(): Promise<TripX> {
  const [t, me, members] = await Promise.all([must(api.GET('/trip')), must(api.GET('/me')), must(api.GET('/members'))]);
  const other = members.find(m => m.role === 'partner' && m.id !== me.member.id);
  return {
    voters: { me: slug(me.member.id), partner: other && { id: slug(other.id), short: other.short ?? other.name?.split(' ')[0] ?? 'Partner' } },
    destination: t.destination ?? '', decided: t.decided ?? false, from: t.from ?? '', to: t.to ?? '',
    budget: t.budget ?? 0, booked: t.booked,
    research: t.research.map(researchFromApi),
    days: t.days.map(d => ({ id: d.id, date: d.date ?? '', title: d.title ?? '', items: d.items ?? [] })),
    packing: { mine: t.packing.mine.map(packFromApi), shared: t.packing.shared.map(packFromApi), partner: [] },
    partnerPacked: t.packing.partner,
    documents: t.documents.map(d => ({ id: d.id, name: d.name ?? '', done: d.done ?? false, file: d.file ? { name: d.file.name, url: d.file.url } : undefined })),
  };
}

/** Only the trip's own fields; research, days, packing and documents have their own calls. */
export function patchTrip(p: Partial<TripX>) {
  const body: Schemas['TripInput'] = {};
  if (p.destination !== undefined) body.destination = p.destination;
  if (p.decided !== undefined) body.decided = p.decided;
  if (p.from !== undefined) body.from = p.from || null;
  if (p.to !== undefined) body.to = p.to || null;
  if (p.budget !== undefined) body.budget = p.budget;
  return Object.keys(body).length ? must(api.PATCH('/trip', { body })) : Promise.resolve();
}

export function saveResearch(r: ResearchItem, isNew: boolean) {
  const body: Schemas['ResearchItemInput'] = { title: r.title, kind: r.kind, notes: r.notes, status: r.status, link: r.link ?? null, price: r.price ?? null };
  return isNew
    ? must(api.POST('/trip/research', { body: { ...body, title: r.title, kind: r.kind } }))
    : must(api.PATCH('/trip/research/{researchId}', { params: { path: { researchId: r.id } }, body }));
}

export const deleteResearch = (id: string) => must(api.DELETE('/trip/research/{researchId}', { params: { path: { researchId: id } } }));

export const vote = (id: string, choice: 'up' | 'down' | null) =>
  must(api.PUT('/trip/research/{researchId}/vote', { params: { path: { researchId: id } }, body: { vote: choice } }));

export function saveDay(d: Trip['days'][number], isNew: boolean) {
  const body = { date: d.date, title: d.title, items: d.items };
  return isNew
    ? must(api.POST('/trip/days', { body }))
    : must(api.PATCH('/trip/days/{dayId}', { params: { path: { dayId: d.id } }, body }));
}

export const deleteDay = (id: string) => must(api.DELETE('/trip/days/{dayId}', { params: { path: { dayId: id } } }));

export const addPacking = (item: string, list: 'shared' | 'mine') => must(api.POST('/trip/packing', { body: { item, list } }));
export const setPacked = (id: string, packed: boolean) =>
  must(api.PATCH('/trip/packing/{packingId}', { params: { path: { packingId: id } }, body: { packed } }));
export const deletePacking = (id: string) => must(api.DELETE('/trip/packing/{packingId}', { params: { path: { packingId: id } } }));

export const addTripDocument = (name: string) => must(api.POST('/trip/documents', { body: { name } }));
export const setTripDocumentDone = (id: string, done: boolean) =>
  must(api.PATCH('/trip/documents/{tripDocumentId}', { params: { path: { tripDocumentId: id } }, body: { done } }));
export async function attachTripDocument(id: string, file: File) {
  const ref = await upload(file, file.name);
  return must(api.PATCH('/trip/documents/{tripDocumentId}', { params: { path: { tripDocumentId: id } }, body: { fileId: ref.id } }));
}
export const deleteTripDocument = (id: string) =>
  must(api.DELETE('/trip/documents/{tripDocumentId}', { params: { path: { tripDocumentId: id } } }));
