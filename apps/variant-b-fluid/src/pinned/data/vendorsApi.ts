/**
 * Vendors through the API (#13), in the mock's Vendor shape. Paid and balance
 * are the server's, from the vendor's instalments.
 */
import { must, type Schemas } from '@api/client';
import type { Vendor, VendorPayment } from '@mock';
import { api } from './apiBase';

export type VendorSummary = Schemas['VendorSummary'];
/** A new instalment: no label is fine (the page shows "Instalment"). */
export interface NewInstalment { instalment?: string; amount: number; due: string }

const paymentFromApi = (p: Schemas['VendorPayment']): VendorPayment => ({
  id: p.id, instalment: p.instalment, amount: p.amount ?? 0, due: p.due ?? '', paidOn: p.paidOn ?? null,
});

export const vendorFromApi = (v: Schemas['Vendor']): Vendor => ({
  id: v.id, name: v.name ?? '', category: v.category ?? '', status: v.status ?? 'researching',
  quote: v.quote || undefined, paid: v.paid, balance: v.balance, rating: v.rating ?? 0,
  contact: v.contact, phone: v.phone, instagram: v.instagram, functions: v.functionIds ?? [],
  nextStep: v.nextStep ?? '', note: v.note, inclusions: v.inclusions, deliverables: v.deliverables,
  payments: (v.payments ?? []).map(paymentFromApi),
});

export const loadVendors = async () => (await must(api.GET('/vendors'))).map(vendorFromApi);
export const loadSummary = () => must(api.GET('/vendors/summary'));

type VendorBody = Schemas['VendorInput'];

/** The vendor's editable fields as the API takes them. */
function vendorFields(v: Vendor): VendorBody {
  return {
    name: v.name, category: v.category, status: v.status, quote: v.quote ?? 0, rating: v.rating,
    contact: v.contact ?? '', phone: v.phone ?? '', instagram: v.instagram ?? '', functionIds: v.functions,
    nextStep: v.nextStep, note: v.note ?? '', inclusions: v.inclusions ?? '', deliverables: v.deliverables ?? '',
  };
}

/** Create, or send what changed since `before`; a new vendor leaves empty text out. */
export async function saveVendor(v: Vendor, before: Vendor | undefined): Promise<Vendor> {
  const now = vendorFields(v);
  const was = before ? vendorFields(before) : undefined;
  const body = Object.fromEntries(Object.entries(now).filter(([k, x]) =>
    was ? JSON.stringify(x) !== JSON.stringify(was[k as keyof VendorBody]) : x !== '')) as VendorBody;
  const saved = before
    ? await must(api.PATCH('/vendors/{vendorId}', { params: { path: { vendorId: v.id } }, body }))
    : await must(api.POST('/vendors', { body: { ...body, name: v.name, category: v.category } }));
  return vendorFromApi(saved);
}

export const setStatus = async (id: string, status: Vendor['status']) =>
  vendorFromApi(await must(api.PATCH('/vendors/{vendorId}', { params: { path: { vendorId: id } }, body: { status } })));

export const deleteVendor = (id: string) => must(api.DELETE('/vendors/{vendorId}', { params: { path: { vendorId: id } } }));

export const addPayment = (vendorId: string, p: NewInstalment) =>
  must(api.POST('/vendors/{vendorId}/payments', { params: { path: { vendorId } }, body: p }));

export const setPaid = (paymentId: string, paidOn: string | null) =>
  must(api.PATCH('/vendor-payments/{paymentId}', { params: { path: { paymentId } }, body: { paidOn } }));

export const deletePayment = (paymentId: string) =>
  must(api.DELETE('/vendor-payments/{paymentId}', { params: { path: { paymentId } } }));
