/**
 * Variant B in API mode. The screens change the store as they always have (the
 * same `set`, `upsert`, `patchTask` or `setBudget` calls as in mock mode); this
 * module watches each API-backed slice, works out what changed, and sends it
 * through the shared adapters in `@data`. Once a slice's writes have all
 * landed, it reloads that slice from the server, so the screens end up showing
 * what's saved (ids, totals, statuses). Loads go through `fromServer`, which
 * never sends anything back.
 *
 * Writes to one slice go out in order, one at a time: a write can name a row
 * made a moment ago, whose POST has landed by then. A row the screens made
 * keeps its local id on screen until the reload; `apiId` maps it meanwhile.
 */
import type { BudgetCategory, BudgetColumn, CalendarEvent, Task } from '@mock';
import * as tasksApi from '@data/tasksApi';
import * as calendarApi from '@data/calendarApi';
import * as budgetApi from '@data/budgetApi';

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

interface Lane { queue: Promise<unknown>; waiting: number }
const lanes = new Map<string, Lane>();

/** Run `write` after the slice's earlier writes; when none is left, reload the slice. */
export function enqueue(slice: string, write: () => Promise<unknown>, reload: () => Promise<void>) {
  const lane = lanes.get(slice) ?? { queue: Promise.resolve(), waiting: 0 };
  lanes.set(slice, lane);
  lane.waiting += 1;
  const run = lane.queue.then(write);
  lane.queue = run.catch(() => undefined);
  run.catch(e => say((e as Error).message || 'Something went wrong'))
    .finally(() => { lane.waiting -= 1; if (lane.waiting === 0) void reload(); });
}
/** Whether a slice has writes still going out (a load then would be stale). */
export const busy = (slice: string) => (lanes.get(slice)?.waiting ?? 0) > 0;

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
          if (s.done) await tasksApi.setSubtaskDone(made.id, sid, true);
        }
      }, reload);
      continue;
    }
    const changed = Object.fromEntries(TASK_FIELDS.filter(k => !same(t[k], was[k])).map(k => [k, t[k]])) as Partial<Task>;
    if (Object.keys(changed).length) enqueue('tasks', () => tasksApi.updateTask(apiId(t.id), changed), reload);
    t.subtasks.forEach((s, i) => {
      const old = s.id ? was.subtasks.find(x => x.id === s.id) : was.subtasks[i];
      if (!s.id && i >= was.subtasks.length) {
        enqueue('tasks', async () => {
          const sid = await tasksApi.addSubtask(apiId(t.id), s.title);
          if (s.done) await tasksApi.setSubtaskDone(apiId(t.id), sid, true);
        }, reload);
      } else if (s.id && old && old.done !== s.done) {
        const sid = s.id;
        enqueue('tasks', () => tasksApi.setSubtaskDone(apiId(t.id), sid, s.done), reload);
      }
    });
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
