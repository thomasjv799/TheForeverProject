/**
 * Connected MCP clients and the activity feed through the API (#20).
 * - Connections are the caller's own: Claude Desktop and other MCP clients
 *   they signed in to /mcp with. Revoking one stops its tokens at once.
 * - Activity entries become the mock's `Activity` (who, a sentence, how long
 *   ago), keeping `via` so the screens can show "Thomas, via Claude Desktop".
 */
import { must, type Schemas } from '@api/client';
import type { Activity, Connection } from '@mock';
import { api, slug } from './apiBase';
import { ago } from './tasksApi';

export async function loadConnections(): Promise<Connection[]> {
  return must(api.GET('/me/connections'));
}

export async function revokeConnection(id: string): Promise<void> {
  await must(api.DELETE('/me/connections/{connectionId}', { params: { path: { connectionId: id } } }));
}

type Entry = Schemas['ActivityEntry'];

/** "completed 'Book the choir'", in the screens' lower-case sentence style. */
export function describe(e: Entry): string {
  const what = `'${e.object.label}'`;
  if (e.verb === 'moved' && e.change?.field === 'status') return `moved ${what} to ${String(e.change.to)}`;
  return `${e.verb} ${what}`;
}

export function activityFromApi(e: Entry, now = Date.now()): Activity {
  const when = ago(e.at, now);
  return {
    by: slug(e.actorId),
    text: describe(e),
    ago: when === 'now' ? 'just now' : `${when} ago`,
    ...(e.via ? { via: e.via } : {}),
  };
}

export async function loadActivity(): Promise<Activity[]> {
  return (await must(api.GET('/activity', { params: { query: { limit: 50 } } }))).map(e => activityFromApi(e));
}
