/**
 * The caller's private calendar feed link through the API (#22): an .ics URL
 * to paste into Google or Apple Calendar. The server keeps only a hash of it,
 * so the URL comes back once, from makeCalendarFeed; after that, the link's
 * dates are all anyone can see. Making a new one replaces the old.
 */
import { ApiProblem, must } from '@api/client';
import type { CalendarFeed } from '@mock';
import { api } from './apiBase';

/** The caller's link, or null if they haven't made one (the API answers 204). */
export async function loadCalendarFeed(): Promise<CalendarFeed | null> {
  return (await must(api.GET('/me/calendar-feed'))) ?? null;
}

export async function makeCalendarFeed(): Promise<CalendarFeed> {
  return must(api.POST('/me/calendar-feed'));
}

/** A link that's already gone (revoked in another tab, say) counts as revoked. */
export async function revokeCalendarFeed(): Promise<void> {
  try { await must(api.DELETE('/me/calendar-feed')); }
  catch (e) { if (!(e instanceof ApiProblem && e.status === 404)) throw e; }
}
