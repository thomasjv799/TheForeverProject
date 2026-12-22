/**
 * The budget sheet through the API (#10), in the mock shapes the grid uses.
 *
 * The grid makes rows and columns with local ids and keeps addressing them by
 * those ids, so nothing on screen changes id under the cursor. This module
 * maps local ids (and custom column keys) to the API's, and sends every write
 * in order through one queue: a write can name a row made a moment ago, since
 * that row's POST has landed by the time the write goes out.
 */
import { ApiProblem, must, type Schemas } from '@api/client';
import type { BudgetCategory, BudgetColumn, BudgetTargets, Contribution, MemberId, Payment, Source } from '@mock';
import { api, memberId, slug } from './apiBase';

export interface ServerTotals { committed: number; spent: number; left: number; budget: number; contributed?: number }
/** What a Source pledged and has paid, as the server totals them. */
export interface SourceTotals { pledged: number; paid: number }
export interface Sheet {
  categories: BudgetCategory[];
  columns: BudgetColumn[];
  sources: Source[];
  contributions: Contribution[];
  /** The combined Target and each Partner's personal Target (#35). */
  targets: BudgetTargets;
  /** The server's figures, per line and per source (by the ids the screen uses) and for the sheet;
   * `planned` is what's planned against the combined Target and per Partner. */
  totals: {
    lines: Record<string, ServerTotals>; sources: Record<string, SourceTotals>; sheet: ServerTotals;
    planned: { combined: number; partners: Partial<Record<MemberId, number>> };
  };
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
let failed = 0;
/** Writes started so far: a load is current only if this hasn't moved while it ran. */
export const writesStarted = () => started;
/** Writes that have failed so far. */
export const writesFailed = () => failed;
/** Whether a write is waiting or being saved. */
export const unsaved = () => waiting > 0;
/** Resolves once every write started so far has landed or failed (never rejects). */
export const settled = (): Promise<unknown> => queue;

/** Run `write` after every write before it. Resolves true when the queue is empty afterwards. */
export function enqueue(write: () => Promise<unknown>): Promise<boolean> {
  waiting += 1; started += 1;
  const run = queue.then(write);
  queue = run.catch(() => { failed += 1; });
  return run.finally(() => { waiting -= 1; }).then(() => waiting === 0);
}

const custom = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [apiOf(k), v]));

function paymentFromApi(p: Schemas['Payment']): Payment {
  return {
    id: localOf(p.id), spent: p.spent ?? 0, note: p.note ?? '', sourceId: p.sourceId ? localOf(p.sourceId) : null,
    custom: Object.fromEntries(Object.entries(p.custom ?? {}).map(([k, v]) => [localOf(k), v])),
  };
}

const sourceFromApi = (x: Schemas['Source']): Source => ({ id: localOf(x.id), name: x.name ?? '', side: x.side ?? null });
const contributionFromApi = (c: Schemas['Contribution']): Contribution => ({ id: localOf(c.id), sourceId: localOf(c.sourceId ?? ''), amount: c.amount ?? null });
const totalsOf = (sources: Schemas['Source'][]): Record<string, SourceTotals> => Object.fromEntries(sources.map(x => [localOf(x.id), x.totals]));

/** The sources the caller may see and their contributions, without the sheet: all a Coordinator gets of the budget. */
export async function loadSources(): Promise<{ sources: Source[]; contributions: Contribution[]; sourceTotals: Record<string, SourceTotals> }> {
  const [sources, contributions] = await Promise.all([must(api.GET('/budget/sources')), must(api.GET('/budget/contributions'))]);
  return { sources: sources.map(sourceFromApi), contributions: contributions.map(contributionFromApi), sourceTotals: totalsOf(sources) };
}

export async function loadBudget(): Promise<Sheet> {
  const b = await must(api.GET('/budget'));
  return {
    categories: b.categories.map(c => ({
      id: localOf(c.id), name: c.name ?? '', budget: c.budget ?? 0, note: c.note ?? undefined, ownerId: c.ownerId ? slug(c.ownerId) : undefined,
      items: (c.items ?? []).map(i => ({ id: localOf(i.id), name: i.name ?? '', amount: i.amount ?? 0, payments: (i.payments ?? []).map(paymentFromApi) })),
    })),
    columns: b.columns.map(c => ({ id: c.id, key: localOf(c.key ?? ''), label: c.label ?? '', visible: c.visible ?? true, custom: c.custom ?? false })),
    sources: b.sources.map(sourceFromApi),
    contributions: b.contributions.map(contributionFromApi),
    targets: {
      combined: b.targets.combined.target ?? null,
      personal: Object.fromEntries(b.targets.partners.map(p => [slug(p.memberId), p.target ?? null])),
    },
    totals: {
      lines: Object.fromEntries(b.categories.map(c => [localOf(c.id), c.totals])),
      sources: totalsOf(b.sources),
      sheet: b.totals,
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
type PaymentPatch = Partial<Pick<Payment, 'spent' | 'note' | 'sourceId' | 'custom'>>;

const path = <K extends string>(key: K, local: string) => ({ params: { path: { [key]: apiOf(local) } as Record<K, string> } });
const paymentBody = (p: PaymentPatch) => ({
  ...p, ...(p.custom ? { custom: custom(p.custom) } : {}), ...(p.sourceId !== undefined ? { sourceId: p.sourceId && apiOf(p.sourceId) } : {}),
});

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

/* ---------- Sources and Contributions (#34) ---------- */

export async function addSource(local: string, name: string) {
  remember(local, (await must(api.POST('/budget/sources', { body: { name } }))).id);
}
/** Rename, or move to `position` in the list (the server renumbers the rest). */
export async function patchSource(local: string, p: { name?: string; position?: number }) {
  await must(api.PATCH('/budget/sources/{sourceId}', { ...path('sourceId', local), body: p }));
}
/** Move a source up (-1) or down (1) past `other`, for someone who doesn't see every source: the upper of the two takes
 * the lower one's place, so whatever they can't see stays where it was. */
export async function moveSourcePast(local: string, other: string, by: -1 | 1) {
  const [upper, lower] = by === 1 ? [local, other] : [other, local];
  const position = (await must(api.GET('/budget/sources'))).find(x => x.id === apiOf(lower))?.position;
  if (position !== undefined) await patchSource(upper, { position });
}
/** A source in use is refused (409): the error says how many payments and contributions use it. */
export async function deleteSource(local: string) {
  try {
    await must(api.DELETE('/budget/sources/{sourceId}', path('sourceId', local)));
  } catch (e) {
    if (e instanceof ApiProblem && e.problem?.type === '/problems/source-in-use') throw new Error(`${e.message}. Move or clear them first.`);
    throw e;
  }
}
export async function addContribution(local: string, sourceLocal: string, amount: number | null) {
  remember(local, (await must(api.POST('/budget/contributions', { body: { sourceId: apiOf(sourceLocal), amount } }))).id);
}
export async function patchContribution(local: string, amount: number | null) {
  await must(api.PATCH('/budget/contributions/{contributionId}', { ...path('contributionId', local), body: { amount } }));
}
export async function deleteContribution(local: string) {
  await must(api.DELETE('/budget/contributions/{contributionId}', path('contributionId', local)));
}
