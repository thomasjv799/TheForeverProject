/**
 * Functions, run-sheets, appointments and the workspace through the API (#9),
 * adapted to the mock shapes the screens use (member ids as in apiBase).
 */
import { must, type Schemas } from '@api/client';
import type { CalendarEvent, RunSheetItem, WeddingFunction, Workspace } from '@mock';
import { workspace as mockWorkspace } from '@mock';
import { api, isApiMember, memberId, slug } from './apiBase';

const IST_MS = 5.5 * 3600e3;
const istDate = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const istTime = (ms: number) => new Date(ms + IST_MS).toISOString().slice(11, 16);
/** Today's date in India, `offset` days on. */
export const istDay = (offset = 0) => istDate(Date.now() + offset * 864e5);
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A calendar row standing for a function (not an appointment): open the function, don't edit it. */
export const isFunctionRow = (e: CalendarEvent) => e.functionId !== undefined && e.id === e.functionId;

export function workspaceFromApi(w: Schemas['Workspace']): Workspace {
  const at = w.weddingDateTime ?? null;
  return {
    couple: mockWorkspace.couple,  // the API has no such field; the screens only use it for names
    today: istDay(),
    weddingDateTime: at,
    weddingDate: at ? istDate(Date.parse(at)) : '',
    weddingTime: at ? istTime(Date.parse(at)) : '',
    weddingFunctionId: w.weddingFunctionId ?? null,
    place: w.place ?? '',
    tradition: w.tradition ?? '',
    tagline: w.tagline ?? '',
  };
}

export function functionFromApi(f: Schemas['WeddingFunction']): WeddingFunction {
  const sw = f.swatches ?? [];
  return {
    id: f.id, name: f.name ?? '', subtitle: f.subtitle ?? '', date: f.date ?? '',
    time: f.time ?? f.timeNote ?? '', venue: f.venue ?? '',
    // Display fallbacks, not data: the screens need a colour, and '—' is how they show no dress code.
    color: f.color ?? 'var(--gold)', dressCode: f.dressCode ?? '—', swatches: [sw[0], sw[1], sw[2]].filter(Boolean) as WeddingFunction['swatches'],
    invited: f.invited, confirmed: f.confirmed, readiness: f.readiness, status: f.status, guestEvent: f.guestEvent ?? false,
  };
}

export function runSheetItemFromApi(i: Schemas['RunSheetItem']): RunSheetItem {
  return {
    id: i.id, position: i.position ?? 0, time: i.time ?? '', segment: i.segment ?? '', note: i.note ?? '',
    owner: i.ownerMemberId ? slug(i.ownerMemberId) : (i.ownerLabel ?? ''), status: i.status ?? 'draft',
  };
}

export function eventFromApi(e: Schemas['CalendarEvent'] | Schemas['CalendarEntry']): CalendarEvent {
  return {
    id: e.id, title: e.title ?? '', date: e.date ?? '', time: e.time ?? e.timeNote ?? undefined,
    place: e.place ?? undefined, who: (e.who ?? []).map(slug), functionId: e.functionId ?? undefined,
  };
}

const eventToApi = (e: CalendarEvent): Schemas['CalendarEventInput'] => ({
  title: e.title, date: e.date,
  time: e.time && CLOCK.test(e.time) ? e.time : null,
  timeNote: e.time && !CLOCK.test(e.time) ? e.time : null,
  place: e.place || null, who: e.who.map(memberId), functionId: e.functionId ?? null,
});

export async function loadWorkspace(): Promise<Workspace> {
  return workspaceFromApi(await must(api.GET('/workspace')));
}

/** Mark a function as The wedding (null: none is); the workspace with its new countdown date. */
export async function markTheWedding(functionId: string | null): Promise<Workspace> {
  return workspaceFromApi(await must(api.PATCH('/workspace', { body: { weddingFunctionId: functionId } })));
}

/** Functions with their run-sheets, keyed by function id. */
export async function loadFunctions(): Promise<{ functions: WeddingFunction[]; runSheets: Record<string, RunSheetItem[]> }> {
  const list = await must(api.GET('/functions'));
  const sheets = await Promise.all(list.map(f => must(api.GET('/functions/{functionId}/run-sheet', { params: { path: { functionId: f.id } } }))));
  return {
    functions: list.map(functionFromApi),
    runSheets: Object.fromEntries(list.map((f, i) => [f.id, sheets[i].map(runSheetItemFromApi)])),
  };
}

export async function loadRunSheet(functionId: string): Promise<RunSheetItem[]> {
  return (await must(api.GET('/functions/{functionId}/run-sheet', { params: { path: { functionId } } }))).map(runSheetItemFromApi);
}

/** Add or save a slot; its `time` is 'HH:MM' or ''. The owner is a member or free text, so the other is always cleared. */
export async function saveRunSheetItem(functionId: string, i: RunSheetItem, isNew: boolean): Promise<RunSheetItem> {
  const ofMember = isApiMember(i.owner);
  const body: Schemas['RunSheetItemInput'] = {
    time: i.time || null, segment: i.segment, note: i.note || null, status: i.status, position: i.position,
    ownerMemberId: ofMember ? memberId(i.owner) : null, ownerLabel: ofMember ? null : i.owner || null,
  };
  return runSheetItemFromApi(isNew
    ? await must(api.POST('/functions/{functionId}/run-sheet', { params: { path: { functionId } }, body: { ...body, segment: i.segment } }))
    : await must(api.PATCH('/run-sheet-items/{itemId}', { params: { path: { itemId: i.id } }, body })));
}

export async function moveRunSheetItem(id: string, position: number): Promise<void> {
  await must(api.PATCH('/run-sheet-items/{itemId}', { params: { path: { itemId: id } }, body: { position } }));
}

export async function deleteRunSheetItem(id: string): Promise<void> {
  await must(api.DELETE('/run-sheet-items/{itemId}', { params: { path: { itemId: id } } }));
}

/** Appointments and functions between two dates, as the month calendar shows
 * them. (Dated tasks come from the tasks list, as in mock mode.) */
export async function loadEvents(from: string, to: string): Promise<CalendarEvent[]> {
  const rows = await must(api.GET('/calendar', { params: { query: { from, to } } }));
  return rows.filter(r => r.kind !== 'task').map(eventFromApi);
}

export async function createEvent(e: CalendarEvent): Promise<CalendarEvent> {
  return eventFromApi(await must(api.POST('/events', { body: { ...eventToApi(e), title: e.title, date: e.date } })));
}

export async function updateEvent(e: CalendarEvent): Promise<CalendarEvent> {
  return eventFromApi(await must(api.PATCH('/events/{eventId}', { params: { path: { eventId: e.id } }, body: eventToApi(e) })));
}

export async function deleteEvent(id: string): Promise<void> {
  await must(api.DELETE('/events/{eventId}', { params: { path: { eventId: id } } }));
}

/** What Onboarding (#37) and Events (#42) set on a Function. Null date and time: "not fixed yet". */
export interface FunctionFields { name?: string; subtitle?: string | null; date?: string | null; time?: string | null; venue?: string | null; guestEvent?: boolean }

export async function createFunction(name: string, fields: Omit<FunctionFields, 'name'> = {}): Promise<WeddingFunction> {
  return functionFromApi(await must(api.POST('/functions', { body: { ...fields, name } })));
}

export async function updateFunction(id: string, fields: FunctionFields): Promise<WeddingFunction> {
  return functionFromApi(await must(api.PATCH('/functions/{functionId}', { params: { path: { functionId: id } }, body: fields })));
}

export async function deleteFunction(id: string): Promise<void> {
  await must(api.DELETE('/functions/{functionId}', { params: { path: { functionId: id } } }));
}
