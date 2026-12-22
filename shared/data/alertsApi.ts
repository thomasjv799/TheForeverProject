/**
 * The caller's email alerts through the API (#64): whether they're on, how
 * many days ahead for each kind, and other days for single items. The server
 * sends the emails; `available` says whether it's set up to.
 */
import { must } from '@api/client';
import type { AlertDays, AlertKind, Alerts } from '@mock';
import { api } from './apiBase';

export async function loadAlerts(): Promise<Alerts> {
  return must(api.GET('/me/alerts'));
}

export async function saveAlerts(enabled: boolean, days: AlertDays): Promise<Alerts> {
  return must(api.PUT('/me/alerts', { body: { enabled, days } }));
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
