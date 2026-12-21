/**
 * The budget sheet through the API (#10), in the mock shapes the grid uses.
 *
 * The grid makes rows and columns with local ids and keeps addressing them by
 * those ids, so nothing on screen changes id under the cursor. This module
 * maps local ids (and custom column keys) to the API's, and sends every write
 * in order through one queue: a write can name a row made a moment ago, since
 * that row's POST has landed by the time the write goes out.
 */
import { must, type Schemas } from '@api/client';
import type { BudgetCategory, BudgetColumn, BudgetTargets, Contribution, MemberId, Payment } from '@mock';
import { api, memberId, slug } from './apiBase';

export interface ServerTotals { committed: number; spent: number; left: number; budget: number; contributed?: number }
export interface Sheet {
  categories: BudgetCategory[];
  columns: BudgetColumn[];
  contributions: Contribution[];
  /** The combined Target and each Partner's personal Target (#35). */
  targets: BudgetTargets;
  /** The server's figures, per line (by the id the grid uses) and for the sheet;
   * `planned` is what's planned against the combined Target and per Partner. */
  totals: { lines: Record<string, ServerTotals>; sheet: ServerTotals; planned: { combined: number; partners: Partial<Record<MemberId, number>> } };
}

/** Local id or key -> the API's, once its POST lands; and back. */
const toApi = new Map<string, string>();
const toLocal = new Map<string, string>();
const remember = (local: string, apiId: string) => { toApi.set(local, apiId); toLocal.set(apiId, local); };
const apiOf = (local: string) => toApi.get(local) ?? local;
const localOf = (apiId: string) => toLocal.get(apiId) ?? apiId;
/** Local custom column key -> the API column's id, for columns made this session. */
const columnIds = new Map<string, string>();

let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;
let started = 0;
/** Writes started so far: a load is current only if this hasn't moved while it ran. */
export const writesStarted = () => started;

/** Run `write` after every write before it. Resolves true when the queue is empty afterwards. */
export function enqueue(write: () => Promise<unknown>): Promise<boolean> {
  waiting += 1; started += 1;
  const run = queue.then(write);
  queue = run.catch(() => undefined);
  return run.finally(() => { waiting -= 1; }).then(() => waiting === 0);
}

const custom = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [apiOf(k), v]));

function paymentFromApi(p: Schemas['Payment']): Payment {
  return {
    id: localOf(p.id), spent: p.spent ?? 0, note: p.note ?? '', source: p.source ?? '',
    custom: Object.fromEntries(Object.entries(p.custom ?? {}).map(([k, v]) => [localOf(k), v])),
  };
}

export async function loadBudget(): Promise<Sheet> {
  const b = await must(api.GET('/budget'));
  return {
    categories: b.categories.map(c => ({
      id: localOf(c.id), name: c.name ?? '', budget: c.budget ?? 0, note: c.note ?? undefined, ownerId: c.ownerId ? slug(c.ownerId) : undefined,
      items: (c.items ?? []).map(i => ({ id: localOf(i.id), name: i.name ?? '', amount: i.amount ?? 0, payments: (i.payments ?? []).map(paymentFromApi) })),
    })),
    columns: b.columns.map(c => ({ id: c.id, key: localOf(c.key ?? ''), label: c.label ?? '', visible: c.visible ?? true, custom: c.custom ?? false })),
    contributions: b.contributions.map(c => ({ source: c.source ?? 'Couple', amount: c.amount ?? 0 })),
    targets: {
      combined: b.targets.combined.target ?? null,
      personal: Object.fromEntries(b.targets.partners.map(p => [slug(p.memberId), p.target ?? null])),
    },
    totals: {
      lines: Object.fromEntries(b.categories.map(c => [localOf(c.id), c.totals])), sheet: b.totals,
      planned: { combined: b.targets.combined.planned, partners: Object.fromEntries(b.targets.partners.map(p => [slug(p.memberId), p.planned])) },
    },
  };
}

/** The combined Target, and the caller's own personal Target; null clears one. */
export async function setTargets(p: { combined?: number | null; personal?: number | null }) {
  await must(api.PATCH('/budget/targets', { body: p }));
}

/** `ownerId: null` makes a line shared again. */
type CategoryPatch = Partial<Pick<BudgetCategory, 'name' | 'budget' | 'note'>> & { ownerId?: MemberId | null };
const categoryBody = ({ ownerId, ...rest }: CategoryPatch) =>
  ownerId === undefined ? rest : { ...rest, ownerId: ownerId === null ? null : memberId(ownerId) };
type ItemPatch = { name?: string; amount?: number };
type PaymentPatch = Partial<Pick<Payment, 'spent' | 'note' | 'source' | 'custom'>>;

const path = <K extends string>(key: K, local: string) => ({ params: { path: { [key]: apiOf(local) } as Record<K, string> } });
const paymentBody = (p: PaymentPatch) => ({ ...p, ...(p.custom ? { custom: custom(p.custom) } : {}) });

export async function addCategory(local: string, p: CategoryPatch & { name: string }) {
  remember(local, (await must(api.POST('/budget/categories', { body: categoryBody(p) }))).id);
}
export async function patchCategory(local: string, p: CategoryPatch) {
  await must(api.PATCH('/budget/categories/{categoryId}', { ...path('categoryId', local), body: categoryBody(p) }));
}
export async function deleteCategory(local: string) {
  await must(api.DELETE('/budget/categories/{categoryId}', path('categoryId', local)));
}
export async function addItem(categoryLocal: string, local: string, p: ItemPatch & { name: string }) {
  remember(local, (await must(api.POST('/budget/categories/{categoryId}/items', { ...path('categoryId', categoryLocal), body: p }))).id);
}
export async function patchItem(local: string, p: ItemPatch) {
  await must(api.PATCH('/budget/items/{itemId}', { ...path('itemId', local), body: p }));
}
export async function deleteItem(local: string) {
  await must(api.DELETE('/budget/items/{itemId}', path('itemId', local)));
}
export async function addPayment(itemLocal: string, local: string, p: PaymentPatch) {
  const body = { ...paymentBody(p), spent: p.spent ?? 0 };
  remember(local, (await must(api.POST('/budget/items/{itemId}/payments', { ...path('itemId', itemLocal), body }))).id);
}
export async function patchPayment(local: string, p: PaymentPatch) {
  await must(api.PATCH('/budget/payments/{paymentId}', { ...path('paymentId', local), body: paymentBody(p) }));
}
export async function deletePayment(local: string) {
  await must(api.DELETE('/budget/payments/{paymentId}', path('paymentId', local)));
}
/** A custom column; its key on screen stays `localKey`. */
export async function addColumn(localKey: string, label: string) {
  const made = await must(api.POST('/budget/columns', { body: { label } }));
  remember(localKey, made.key);
  columnIds.set(localKey, made.id);
}
const columnId = (c: BudgetColumn) => c.id ?? columnIds.get(c.key) ?? c.key;
export async function patchColumn(c: BudgetColumn, p: { label?: string; visible?: boolean }) {
  await must(api.PATCH('/budget/columns/{columnId}', { params: { path: { columnId: columnId(c) } }, body: p }));
}
export async function deleteColumn(c: BudgetColumn) {
  await must(api.DELETE('/budget/columns/{columnId}', { params: { path: { columnId: columnId(c) } } }));
}
