/**
 * A variant's store in API mode (B and C use it). The screens change the store
 * as they always have (the same `set`, `upsert` or `setBudget` calls as in
 * mock mode); the variant's store subscription calls the diff functions here,
 * which work out what changed and send it
 * through the shared adapters in `@data`. Once a slice's writes have all
 * landed, it reloads that slice from the server, so the screens end up showing
 * what's saved (ids, totals, statuses). Loads go through `fromServer`, which
 * never sends anything back.
 *
 * Every write goes out in order, one at a time, whatever its module: a write
 * can name a row made a moment ago (a subtask of a new task, a room for a new
 * guest), whose POST has landed by then. A row the screens made keeps its
 * local id on screen until the reload; `apiId` maps it meanwhile, so writes
 * look it up when they run, not when they're queued. Nested rows the screens
 * make (subtasks) carry local ids too, and are matched by id, never position.
 */
import type { Appointment, BudgetCategory, BudgetColumn, CalendarEvent, ChallengeRule, DayLog, Doc, Goal, GroomingRoutine, Guest, Habit, JournalEntry, Memory, MemberId, ShoppingItem, Task, Transport, Vendor } from '@mock';
import * as tasksApi from './tasksApi';
import * as calendarApi from './calendarApi';
import * as budgetApi from './budgetApi';
import * as guestsApi from './guestsApi';
import * as logisticsApi from './logisticsApi';
import * as vendorsApi from './vendorsApi';
import * as documentsApi from './documentsApi';
import * as shoppingApi from './shoppingApi';
import * as myspaceApi from './myspaceApi';
import * as journeyApi from './journeyApi';

// ── Bookkeeping ─────────────────────────────────────────────────────────────

let serverDepth = 0;
/** Apply what the server sent without sending it back. */
export function fromServer(apply: () => void) {
  serverDepth += 1;
  try { apply(); } finally { serverDepth -= 1; }
}
export const applyingServer = () => serverDepth > 0;

const ids = new Map<string, string>();
/** The API's id for a row the screens made (or the id itself). */
export const apiId = (id: string) => ids.get(id) ?? id;

type Say = (message: string) => void;
let say: Say = () => undefined;
export const onSyncError = (f: Say) => { say = f; };

let queue: Promise<unknown> = Promise.resolve();
/** Writes queued or running, per slice. */
const waiting = new Map<string, number>();

/** Run `write` after every earlier write; when the slice has none left, reload it. */
export function enqueue(slice: string, write: () => Promise<unknown>, reload: () => Promise<void>) {
  waiting.set(slice, (waiting.get(slice) ?? 0) + 1);
  const run = queue.then(write);
  queue = run.catch(() => undefined);
  run.catch(e => say((e as Error).message || 'Something went wrong'))
    .finally(() => {
      const left = (waiting.get(slice) ?? 1) - 1;
      if (left > 0) { waiting.set(slice, left); return; }
      waiting.delete(slice); void reload();
    });
}
/** Whether a slice has writes still going out (a load then would be stale). */
export const busy = (slice: string) => waiting.has(slice);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map(x => [x.id, x]));

// ── Tasks ───────────────────────────────────────────────────────────────────

const TASK_FIELDS = ['title', 'description', 'owners', 'functionId', 'due', 'status', 'priority', 'bucket', 'module', 'visibility'] as const;

export function tasksChanged(prev: Task[], next: Task[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const t of next) {
    const was = before.get(t.id);
    if (!was) {
      enqueue('tasks', async () => {
        const made = await tasksApi.createTask(t);
        ids.set(t.id, made.id);
        for (const s of t.subtasks) {
          const sid = await tasksApi.addSubtask(made.id, s.title);
          if (s.id) ids.set(s.id, sid);
          if (s.done) await tasksApi.setSubtaskDone(made.id, sid, true);
        }
      }, reload);
      continue;
    }
    const changed = Object.fromEntries(TASK_FIELDS.filter(k => !same(t[k], was[k])).map(k => [k, t[k]])) as Partial<Task>;
    if (Object.keys(changed).length) enqueue('tasks', () => tasksApi.updateTask(apiId(t.id), changed), reload);
    for (const s of t.subtasks) {
      const local = s.id;
      if (!local) continue;  // mock seed rows only; the screens give new ones an id
      const old = was.subtasks.find(x => x.id === local);
      if (!old) {
        enqueue('tasks', async () => {
          const sid = await tasksApi.addSubtask(apiId(t.id), s.title);
          ids.set(local, sid);
          if (s.done) await tasksApi.setSubtaskDone(apiId(t.id), sid, true);
        }, reload);
      } else if (old.done !== s.done) {
        enqueue('tasks', () => tasksApi.setSubtaskDone(apiId(t.id), apiId(local), s.done), reload);
      }
    }
    t.comments.slice(was.comments.length).filter(c => !c.id)
      .forEach(c => enqueue('tasks', () => tasksApi.addComment(apiId(t.id), c.text), reload));
  }
  for (const t of prev) if (!after.has(t.id)) enqueue('tasks', () => tasksApi.deleteTask(apiId(t.id)), reload);
}

// ── Calendar appointments (functions are read only here) ────────────────────

export function eventsChanged(prev: CalendarEvent[], next: CalendarEvent[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const e of next) {
    if (calendarApi.isFunctionRow(e)) continue;
    const was = before.get(e.id);
    if (!was) enqueue('events', async () => { ids.set(e.id, (await calendarApi.createEvent(e)).id); }, reload);
    else if (!same(e, was)) enqueue('events', () => calendarApi.updateEvent({ ...e, id: apiId(e.id) }), reload);
  }
  for (const e of prev) {
    if (!after.has(e.id) && !calendarApi.isFunctionRow(e)) enqueue('events', () => calendarApi.deleteEvent(apiId(e.id)), reload);
  }
}

// ── Budget (budgetApi maps the grid's local ids itself) ─────────────────────

const pick = <T extends object, K extends keyof T>(x: T, was: T, keys: K[]) =>
  Object.fromEntries(keys.filter(k => !same(x[k], was[k])).map(k => [k, x[k]])) as Partial<Pick<T, K>>;

export function budgetChanged(prev: BudgetCategory[], next: BudgetCategory[], reload: () => Promise<void>) {
  const send = (write: () => Promise<unknown>) => enqueue('budget', write, reload);
  const before = byId(prev), after = byId(next);
  for (const c of next) {
    const was = before.get(c.id);
    if (!was) send(() => budgetApi.addCategory(c.id, { name: c.name, budget: c.budget, ...(c.note ? { note: c.note } : {}) }));
    else {
      const p = pick(c, was, ['name', 'budget', 'note']);
      if (Object.keys(p).length) send(() => budgetApi.patchCategory(c.id, p));
    }
    const items = byId(was?.items ?? []), kept = byId(c.items);
    for (const it of c.items) {
      const old = items.get(it.id);
      if (!old) send(() => budgetApi.addItem(c.id, it.id, { name: it.name, amount: it.amount }));
      else {
        const p = pick(it, old, ['name', 'amount']);
        if (Object.keys(p).length) send(() => budgetApi.patchItem(it.id, p));
      }
      const pays = byId(old?.payments ?? []), keptPays = byId(it.payments);
      for (const pay of it.payments) {
        const oldPay = pays.get(pay.id);
        if (!oldPay) send(() => budgetApi.addPayment(it.id, pay.id, { spent: pay.spent, note: pay.note, sourceId: pay.sourceId, custom: pay.custom }));
        else {
          const p = pick(pay, oldPay, ['spent', 'note', 'sourceId', 'custom']);
          if (Object.keys(p).length) send(() => budgetApi.patchPayment(pay.id, p));
        }
      }
      for (const pay of old?.payments ?? []) if (!keptPays.has(pay.id)) send(() => budgetApi.deletePayment(pay.id));
    }
    for (const it of was?.items ?? []) if (!kept.has(it.id)) send(() => budgetApi.deleteItem(it.id));
  }
  for (const c of prev) if (!after.has(c.id)) send(() => budgetApi.deleteCategory(c.id));
}

export function columnsChanged(prev: BudgetColumn[], next: BudgetColumn[], reload: () => Promise<void>) {
  const send = (write: () => Promise<unknown>) => enqueue('budget', write, reload);
  const before = new Map(prev.map(c => [c.key, c])), after = new Map(next.map(c => [c.key, c]));
  for (const c of next) {
    const was = before.get(c.key);
    if (!was) { if (c.custom) send(() => budgetApi.addColumn(c.key, c.label)); continue; }
    const p = pick(c, was, ['label', 'visible']);
    if (Object.keys(p).length) send(() => budgetApi.patchColumn(was, p));
  }
  for (const c of prev) if (!after.has(c.key) && c.custom) send(() => budgetApi.deleteColumn(c));
}

// ── Guests (RSVPs, rooms and pickup details travel on the guest) ───────────

export function guestsChanged(prev: Guest[], next: Guest[], guestFunctions: () => Set<string>, reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const g of next) {
    const was = before.get(g.id);
    if (!was) enqueue('guests', async () => { ids.set(g.id, (await guestsApi.saveGuest(g, undefined, guestFunctions())).id); }, reload);
    else if (!same(g, was)) enqueue('guests', () => guestsApi.saveGuest({ ...g, id: apiId(g.id) }, { ...was, id: apiId(g.id) }, guestFunctions()), reload);
  }
  for (const g of prev) if (!after.has(g.id)) enqueue('guests', () => guestsApi.deleteGuest(apiId(g.id)), reload);
}

/** Car and driver for a pickup (the pickup itself is on the guest). */
export function transportChanged(prev: Transport[], next: Transport[], reload: () => Promise<void>) {
  const before = new Map(prev.map(t => [t.guestId, t]));
  for (const t of next) {
    if (!same(t, before.get(t.guestId))) enqueue('guests', () => logisticsApi.updatePickup({ ...t, guestId: apiId(t.guestId) }), reload);
  }
}

// ── Vendors and their instalments ───────────────────────────────────────────

export function vendorsChanged(prev: Vendor[], next: Vendor[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const v of next) {
    const was = before.get(v.id);
    if (!was) enqueue('vendors', async () => { ids.set(v.id, (await vendorsApi.saveVendor(v, undefined)).id); }, reload);
    else if (!same({ ...v, payments: undefined }, { ...was, payments: undefined })) {
      enqueue('vendors', () => vendorsApi.saveVendor({ ...v, id: apiId(v.id) }, { ...was, id: apiId(v.id) }), reload);
    }
    const pays = byId(was?.payments ?? []), kept = byId(v.payments ?? []);
    for (const p of v.payments ?? []) {
      const old = pays.get(p.id);
      if (!old) {
        enqueue('vendors', async () => {
          const made = await vendorsApi.addPayment(apiId(v.id), { instalment: p.instalment, amount: p.amount, due: p.due });
          ids.set(p.id, made.id);
          if (p.paidOn) await vendorsApi.setPaid(made.id, p.paidOn);
        }, reload);
      } else if (old.paidOn !== p.paidOn) {
        enqueue('vendors', () => vendorsApi.setPaid(apiId(p.id), p.paidOn), reload);
      }
    }
    for (const p of was?.payments ?? []) if (!kept.has(p.id)) enqueue('vendors', () => vendorsApi.deletePayment(apiId(p.id)), reload);
  }
  for (const v of prev) if (!after.has(v.id)) enqueue('vendors', () => vendorsApi.deleteVendor(apiId(v.id)), reload);
}

// ── Documents: the file itself can't live in the store, so the sheet hands it over here ──

const pickedFiles = new Map<string, File>();
/** The file picked for a document the screens are about to add (by its local id). */
export const holdFile = (docId: string, file: File) => { pickedFiles.set(docId, file); };
export const hasFile = (docId: string) => pickedFiles.has(docId);

export function docsChanged(prev: Doc[], next: Doc[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const d of next) {
    const was = before.get(d.id);
    if (!was) {
      const file = pickedFiles.get(d.id);
      if (!file) { say('Choose a file to add a document'); void reload(); continue; }
      enqueue('docs', async () => {
        const made = await documentsApi.addDocument(file, d.folder, d.visibility === 'private' ? 'private' : 'shared');
        ids.set(d.id, made.id); pickedFiles.delete(d.id);
        if (d.name !== made.name) await documentsApi.updateDocument(made.id, { name: d.name });
      }, reload);
      continue;
    }
    const body = Object.fromEntries((['name', 'folder', 'visibility'] as const).filter(k => d[k] !== was[k]).map(k => [k, d[k]]));
    if (Object.keys(body).length) enqueue('docs', () => documentsApi.updateDocument(apiId(d.id), body), reload);
  }
  for (const d of prev) if (!after.has(d.id)) enqueue('docs', () => documentsApi.deleteDocument(apiId(d.id)), reload);
}

// ── Shopping (picked photos and receipts are data: URLs; the adapter uploads them) ──

export function shoppingChanged(prev: ShoppingItem[], next: ShoppingItem[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const it of next) {
    const was = before.get(it.id);
    if (!was) enqueue('shopping', async () => { ids.set(it.id, (await shoppingApi.saveItem(it, undefined)).id); }, reload);
    else if (!same(it, was)) enqueue('shopping', () => shoppingApi.saveItem({ ...it, id: apiId(it.id) }, { ...was, id: apiId(it.id) }), reload);
  }
  for (const it of prev) if (!after.has(it.id)) enqueue('shopping', () => shoppingApi.deleteItem(apiId(it.id)), reload);
}

// ── My space: the challenge ────────────────────────────────────────────────

export function chalRulesChanged(prev: ChallengeRule[], next: ChallengeRule[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const r of next) {
    const was = before.get(r.id);
    if (!was) enqueue('myspace', async () => { ids.set(r.id, (await myspaceApi.addRule(r.label, r.detail ?? '')).id); }, reload);
    else if (r.label !== was.label || r.detail !== was.detail) enqueue('myspace', () => myspaceApi.updateRule(apiId(r.id), { label: r.label, detail: r.detail ?? '' }), reload);
  }
  for (const r of prev) if (!after.has(r.id)) enqueue('myspace', () => myspaceApi.deleteRule(apiId(r.id)), reload);
}

/** A day's ticks, water and note (rule ids made a moment ago map to the API's). */
export function chalLogChanged(prev: DayLog[], next: DayLog[], reload: () => Promise<void>) {
  const before = new Map(prev.map(d => [d.date, d]));
  for (const d of next) {
    const was = before.get(d.date);
    if (!was || same({ done: d.done, waterMl: d.waterMl, note: d.note }, { done: was.done, waterMl: was.waterMl, note: was.note })) continue;
    enqueue('myspace', () => myspaceApi.logDay(d.date, {
      done: Object.fromEntries(Object.entries(d.done).map(([k, v]) => [apiId(k), v])), waterMl: d.waterMl, ...(d.note !== undefined ? { note: d.note } : {}),
    }), reload);
  }
}

export const chalModeChanged = (mode: 'Flexible' | 'Steady' | 'Hard', reload: () => Promise<void>) =>
  enqueue('myspace', () => myspaceApi.updateChallenge({ mode }), reload);

export function weeklyPhotosChanged(prev: { week: number; url?: string }[], next: { week: number; url?: string }[], reload: () => Promise<void>) {
  const before = new Map(prev.map(p => [p.week, p.url]));
  for (const p of next) if (p.url !== before.get(p.week)) enqueue('myspace', () => myspaceApi.setWeeklyPhoto(p.week, p.url), reload);
}

// ── My space: grooming, habits, goals, the journal ──────────────────────────

export function groomingChanged(kind: 'routines' | 'appointments', prev: (GroomingRoutine | Appointment)[], next: (GroomingRoutine | Appointment)[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const x of next) {
    const was = before.get(x.id);
    if (!was) enqueue('myspace', async () => { ids.set(x.id, (await myspaceApi.createGrooming(myspaceApi.groomingBody(kind, x))).id); }, reload);
    else if (!same(x, was)) enqueue('myspace', () => myspaceApi.updateGrooming(apiId(x.id), myspaceApi.groomingBody(kind, x)), reload);
  }
  for (const x of prev) if (!after.has(x.id)) enqueue('myspace', () => myspaceApi.deleteGrooming(apiId(x.id)), reload);
}

export function habitsChanged(prev: Habit[], next: Habit[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const h of next) {
    const was = before.get(h.id);
    if (!was) {
      enqueue('myspace', async () => {
        const made = await myspaceApi.createHabit(h); ids.set(h.id, made.id);
        for (const x of h.history) if (x.done) await myspaceApi.logHabit(made.id, x.date, true);
      }, reload);
      continue;
    }
    if (h.title !== was.title || h.cadence !== was.cadence || h.startDate !== was.startDate) enqueue('myspace', () => myspaceApi.updateHabit({ ...h, id: apiId(h.id) }), reload);
    const old = new Map(was.history.map(x => [x.date, x.done]));
    for (const x of h.history) if (old.get(x.date) !== x.done && !(x.done === false && !old.has(x.date))) enqueue('myspace', () => myspaceApi.logHabit(apiId(h.id), x.date, x.done), reload);
  }
  for (const h of prev) if (!after.has(h.id)) enqueue('myspace', () => myspaceApi.deleteHabit(apiId(h.id)), reload);
}

export function goalsChanged(prev: Goal[], next: Goal[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const g of next) {
    const was = before.get(g.id);
    if (!was) enqueue('myspace', async () => { ids.set(g.id, (await myspaceApi.createGoal(g)).id); }, reload);
    else if (!same(g, was)) enqueue('myspace', () => myspaceApi.updateGoal({ ...g, id: apiId(g.id) }), reload);
  }
  for (const g of prev) if (!after.has(g.id)) enqueue('myspace', () => myspaceApi.deleteGoal(apiId(g.id)), reload);
}

export function journalChanged(prev: JournalEntry[], next: JournalEntry[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const e of next) {
    const was = before.get(e.id);
    if (!was) enqueue('myspace', async () => { ids.set(e.id, (await myspaceApi.createEntry(e.text)).id); }, reload);
    else if (e.text !== was.text || e.date !== was.date) enqueue('myspace', () => myspaceApi.updateEntry({ ...e, id: apiId(e.id) }), reload);
  }
  for (const e of prev) if (!after.has(e.id)) enqueue('myspace', () => myspaceApi.deleteEntry(apiId(e.id)), reload);
}

// ── Our Journey and the honeymoon ───────────────────────────────────────────

export function memoriesChanged(prev: Memory[], next: Memory[], reload: () => Promise<void>) {
  const before = byId(prev), after = byId(next);
  for (const m of next) {
    const was = before.get(m.id);
    if (!was) enqueue('journey', async () => { ids.set(m.id, (await journeyApi.saveMemory(m, undefined)).id); }, reload);
    else if (!same(m, was)) enqueue('journey', () => journeyApi.saveMemory({ ...m, id: apiId(m.id) }, { ...was, id: apiId(m.id) }), reload);
  }
  for (const m of prev) if (!after.has(m.id)) enqueue('journey', () => journeyApi.deleteMemory(apiId(m.id)), reload);
}

/** Rows of a list matched by id: what's new, what changed, what's gone. */
function rows<T extends { id?: string }>(prev: T[], next: T[], add: (x: T) => Promise<string>, change: (x: T, was: T) => Promise<unknown> | undefined, drop: (id: string) => Promise<unknown>, reload: () => Promise<void>) {
  const before = new Map(prev.filter(x => x.id).map(x => [x.id!, x]));
  const kept = new Set(next.map(x => x.id));
  for (const x of next) {
    if (!x.id) continue;  // mock seed rows only; the screens give new ones an id
    const local = x.id, was = before.get(local);
    if (!was) enqueue('trip', async () => { ids.set(local, await add(x)); }, reload);
    else if (!same(x, was)) enqueue('trip', () => change({ ...x, id: apiId(local) }, was) ?? Promise.resolve(), reload);
  }
  for (const x of prev) if (x.id && !kept.has(x.id)) { const id = x.id; enqueue('trip', () => drop(apiId(id)), reload); }
}

export function tripChanged(prev: journeyApi.TripX, next: journeyApi.TripX, reload: () => Promise<void>) {
  const own = (t: journeyApi.TripX) => ({ destination: t.destination, decided: t.decided, from: t.from, to: t.to, budget: t.budget });
  if (!same(own(prev), own(next))) {
    const was = own(prev), now = own(next);
    const p = Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, was[k as keyof typeof was])));
    enqueue('trip', () => journeyApi.patchTrip(p), reload);
  }
  const me: MemberId = next.voters?.me ?? 'thomas';
  rows(prev.research, next.research,
    async r => { const made = await journeyApi.saveResearch(r, true); if (r.votes[me]) await journeyApi.vote(made.id, r.votes[me]!); return made.id; },
    (r, was) => {
      const strip = (x: typeof r) => ({ ...x, id: '', votes: {} });
      const calls: Promise<unknown>[] = [];
      return (async () => {
        if (!same(strip(r), strip(was))) calls.push(journeyApi.saveResearch(r, false));
        if (r.votes[me] !== was.votes[me]) calls.push(journeyApi.vote(r.id, r.votes[me] ?? null));
        await Promise.all(calls);
      })();
    },
    journeyApi.deleteResearch, reload);
  rows(prev.days, next.days, async d => (await journeyApi.saveDay(d, true)).id, d => journeyApi.saveDay(d, false), journeyApi.deleteDay, reload);
  for (const list of ['mine', 'shared'] as const) {
    rows(prev.packing[list], next.packing[list],
      async x => { const made = await journeyApi.addPacking(x.item, list); if (x.packed) await journeyApi.setPacked(made.id, true); return made.id; },
      (x, was) => (x.packed !== was.packed ? journeyApi.setPacked(x.id!, x.packed) : undefined),
      journeyApi.deletePacking, reload);
  }
  rows(prev.documents, next.documents,
    async d => { const made = await journeyApi.addTripDocument(d.name); if (d.done) await journeyApi.setTripDocumentDone(made.id, true); return made.id; },
    (d, was) => (d.done !== was.done ? journeyApi.setTripDocumentDone(d.id!, d.done) : undefined),
    journeyApi.deleteTripDocument, reload);
}
