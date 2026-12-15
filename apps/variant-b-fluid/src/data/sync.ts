/**
 * Variant B in API mode. The screens change the store as they always have (the
 * same `set`, `upsert`, `patchTask` or `setBudget` calls as in mock mode); this
 * module watches each API-backed slice, works out what changed, and sends it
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
import type { BudgetCategory, BudgetColumn, CalendarEvent, Doc, Guest, ShoppingItem, Task, Transport, Vendor } from '@mock';
import * as tasksApi from '@data/tasksApi';
import * as calendarApi from '@data/calendarApi';
import * as budgetApi from '@data/budgetApi';
import * as guestsApi from '@data/guestsApi';
import * as logisticsApi from '@data/logisticsApi';
import * as vendorsApi from '@data/vendorsApi';
import * as documentsApi from '@data/documentsApi';
import * as shoppingApi from '@data/shoppingApi';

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
        if (!oldPay) send(() => budgetApi.addPayment(it.id, pay.id, { spent: pay.spent, note: pay.note, source: pay.source, custom: pay.custom }));
        else {
          const p = pick(pay, oldPay, ['spent', 'note', 'source', 'custom']);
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
