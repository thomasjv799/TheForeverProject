/**
 * The caller's Slack check-in for the Forever Challenge through the API (#64).
 * The code from makeSlackCode comes back once; the link itself appears when the
 * person sends the code to the bot, so load again to see it.
 */
import { ApiProblem, must } from '@api/client';
import type { SlackCheckin, SlackCode } from '@mock';
import { api } from './apiBase';

export async function loadSlack(): Promise<SlackCheckin> {
  return must(api.GET('/me/slack'));
}

export async function makeSlackCode(): Promise<SlackCode> {
  return must(api.POST('/me/slack/code'));
}

export async function setSlackHour(askHour: number): Promise<SlackCheckin> {
  return must(api.PATCH('/me/slack', { body: { askHour } }));
}

/** A link that's already gone ("stop" in Slack, say) counts as unlinked. */
export async function unlinkSlack(): Promise<void> {
  try { await must(api.DELETE('/me/slack')); }
  catch (e) { if (!(e instanceof ApiProblem && e.status === 404)) throw e; }
}
