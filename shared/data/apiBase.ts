/**
 * What every API adapter shares: the client, and member ids. The screens name
 * members by the mock's slugs, so an API member whose short name matches one
 * (the demo's Joel, Tara, Susan, Nevin) takes that slug; everyone else keeps their API id.
 */
import { createApi, must, type Schemas } from '@api/client';
import { members as mockMembers } from '@mock';
import type { MemberId, WeddingSide } from '@mock';

export const api = createApi('/api/v1');

let edits = 0, sending = 0;
/** Counts every edit and every answer to one: a load that saw it change may hold what was there before. */
export const changes = () => edits;
/** An edit that is only on screen so far. */
export const edited = () => { edits += 1; };
/** Whether a write is under way. */
export const writing = () => sending > 0;
const isWrite = (r: Request) => r.method !== 'GET';
const sent = (r: Request) => { if (isWrite(r)) { edits += 1; sending -= 1; } };
api.use({
  onRequest: ({ request }) => { if (isWrite(request)) { edits += 1; sending += 1; } },
  onResponse: ({ request }) => sent(request),
  onError: ({ request }) => sent(request),
});

let toSlug = new Map<string, MemberId>();
let toId = new Map<string, string>();

function learnMembers(list: Schemas['Member'][]) {
  toSlug = new Map(); toId = new Map();
  for (const m of list) {
    const found = mockMembers.find(x => x.short.toLowerCase() === (m.short ?? m.name?.split(' ')[0] ?? '').toLowerCase())?.id;
    // Two members may share a short name: the first takes the slug, the next keeps its id.
    const shown = (found && !toId.has(found) ? found : m.id) as MemberId;
    toSlug.set(m.id, shown); toId.set(shown, m.id);
  }
}

/** The workspace's members, learning their slugs on the way. */
export async function loadMembers(): Promise<Schemas['Member'][]> {
  const list = await must(api.GET('/members'));
  learnMembers(list);
  return list;
}

/** Either Partner says which side of the wedding either Partner is (#64); null takes it back. */
export async function setWeddingSide(shown: MemberId, side: WeddingSide | null): Promise<void> {
  await must(api.PATCH('/members/{memberId}', { params: { path: { memberId: memberId(shown) } }, body: { weddingSide: side } }));
}

/** API member id -> what the screens call that member. */
export const slug = (id: string) => toSlug.get(id) ?? (id as MemberId);
/** What the screens call a member -> their API id. */
export const memberId = (shown: string) => toId.get(shown) ?? shown;
/** Whether a member the screens show (by slug) is a member on the API. */
export const isApiMember = (shown: string) => toId.has(shown);
