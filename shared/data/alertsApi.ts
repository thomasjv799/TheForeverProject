/**
 * The caller's email alerts through the API (#64): whether they're on, how
 * many days ahead for each kind, other days for single items, and who else a
 * Partner sends theirs to. The server
 * sends the emails; `available` says whether it's set up to.
 */
import { ApiProblem, must } from '@api/client';
import type { AlertDays, AlertKind, AlertRecipient, Alerts } from '@mock';
import { api } from './apiBase';

export async function loadAlerts(): Promise<Alerts> {
  return must(api.GET('/me/alerts'));
}

export async function saveAlerts(enabled: boolean, days: AlertDays, toSelf: boolean): Promise<Alerts> {
  return must(api.PUT('/me/alerts', { body: { enabled, days, toSelf } }));
}

/** Other days for one item; null goes back to the days for its kind. */
export async function setItemAlert(kind: AlertKind, itemId: string, days: number[] | null): Promise<void> {
  const params = { path: { kind, alertItemId: itemId } };
  if (days) await must(api.PUT('/me/alerts/items/{kind}/{alertItemId}', { params, body: { days } }));
  else await must(api.DELETE('/me/alerts/items/{kind}/{alertItemId}', { params }));
}

/** Sends one to the address the caller signs in with. */
export async function sendTestAlert(): Promise<void> {
  await must(api.POST('/me/alerts/test'));
}

/** Adds someone, and emails them to confirm. Kept even if that couldn't be sent: `confirmBy` is null then. */
export async function addRecipient(name: string, email: string): Promise<AlertRecipient> {
  return must(api.POST('/me/alerts/recipients', { body: { name, email } }));
}

/** A new address has to confirm before it gets anything. */
export async function changeRecipient(id: string, change: { name?: string; email?: string; paused?: boolean }): Promise<AlertRecipient> {
  return must(api.PATCH('/me/alerts/recipients/{recipientId}', { params: { path: { recipientId: id } }, body: change }));
}

/** One that's already gone (removed in another tab, say) counts as removed. */
export async function removeRecipient(id: string): Promise<void> {
  try { await must(api.DELETE('/me/alerts/recipients/{recipientId}', { params: { path: { recipientId: id } } })); }
  catch (e) { if (!(e instanceof ApiProblem && e.status === 404)) throw e; }
}

/** Sends the confirmation email again; its link replaces the one before. */
export async function askRecipientAgain(id: string): Promise<AlertRecipient> {
  return must(api.POST('/me/alerts/recipients/{recipientId}/confirmation', { params: { path: { recipientId: id } } }));
}
