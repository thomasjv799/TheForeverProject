/**
 * Shopping through the API (#14), in the mock's ShoppingItem shape. Photos and
 * receipts are API files: a new pick is uploaded on save and its id sent; a
 * removed one is sent as null, and the server deletes the old file.
 */
import { must, type Schemas } from '@api/client';
import type { ShoppingItem } from '@mock';
import { api, isApiMember, memberId, slug } from './apiBase';
import { isLocal, uploadFromUrl } from './filesApi';

export function itemFromApi(s: Schemas['ShoppingItem']): ShoppingItem {
  return {
    id: s.id, title: s.title ?? '', list: s.list ?? 'Outfits', forMember: s.forMember ? slug(s.forMember) : '',
    functionId: s.functionId ?? undefined, price: s.price ?? 0, stage: s.stage ?? 'idea', store: s.store,
    tint: s.tint ?? '#F4EFE6', photo: s.photo?.url,
    receipt: s.receipt ? { name: s.receipt.file.name, url: s.receipt.file.url, amount: s.receipt.amount } : undefined,
    hiddenFrom: s.hiddenFrom ? slug(s.hiddenFrom) : undefined, hiddenUntil: s.hiddenUntil ?? undefined,
    pickupDate: s.pickupDate ?? undefined, trialDate: s.trialDate ?? undefined, rental: s.rental ?? undefined,
    createdBy: slug(s.createdBy),
  };
}

export const loadShopping = async () => (await must(api.GET('/shopping'))).map(itemFromApi);

type ItemBody = Schemas['ShoppingItemInput'];

function itemFields(it: ShoppingItem): ItemBody {
  return {
    title: it.title, list: it.list, forMember: isApiMember(it.forMember) ? memberId(it.forMember) : it.forMember,
    functionId: it.functionId ?? null, price: it.price, stage: it.stage, store: it.store ?? '', tint: it.tint,
    hiddenFrom: it.hiddenFrom ? memberId(it.hiddenFrom) : null, hiddenUntil: it.hiddenUntil ?? null,
    pickupDate: it.pickupDate ?? null, trialDate: it.trialDate ?? null, rental: it.rental ?? null,
    ...(it.receipt?.amount !== undefined ? { receiptAmount: it.receipt.amount } : {}),
  };
}

/** A file field's change: a new pick is uploaded, a removal is null, no change is left out. */
async function fileChange(now: string | undefined, was: string | undefined, name: string): Promise<{ id?: string | null }> {
  if (now === was) return {};
  if (!now) return { id: null };
  return isLocal(now) ? { id: (await uploadFromUrl(now, name)).id } : {};
}

export async function saveItem(it: ShoppingItem, before: ShoppingItem | undefined): Promise<ShoppingItem> {
  const now = itemFields(it), was = before ? itemFields(before) : undefined;
  const body = Object.fromEntries(Object.entries(now).filter(([k, v]) =>
    was ? JSON.stringify(v) !== JSON.stringify(was[k as keyof ItemBody]) : v !== '' && v !== null)) as ItemBody;
  const photo = await fileChange(it.photo, before?.photo, `${it.title || 'photo'}.jpg`);
  const receipt = await fileChange(it.receipt?.url, before?.receipt?.url, it.receipt?.name ?? 'receipt');
  if (photo.id !== undefined) body.photoFileId = photo.id;
  if (receipt.id !== undefined) body.receiptFileId = receipt.id;
  const saved = before
    ? await must(api.PATCH('/shopping/{shoppingItemId}', { params: { path: { shoppingItemId: it.id } }, body }))
    : await must(api.POST('/shopping', { body: { ...body, title: it.title, list: it.list } }));
  return itemFromApi(saved);
}

export const deleteItem = (id: string) => must(api.DELETE('/shopping/{shoppingItemId}', { params: { path: { shoppingItemId: id } } }));
