/**
 * What every API adapter shares: the client, and member ids. The screens name
 * members by the mock's slugs, so an API member whose short name matches one
 * (Thomas, Helena, Amma, Jerin) takes that slug; others keep their API id.
 */
import { createApi, must, type Schemas } from '@api/client';
import { members as mockMembers } from '@mock';
import type { MemberId } from '@mock';

export const api = createApi('/api/v1');

let toSlug = new Map<string, MemberId>();
let toId = new Map<string, string>();

function learnMembers(list: Schemas['Member'][]) {
  toSlug = new Map(); toId = new Map();
  for (const m of list) {
    const found = mockMembers.find(x => x.short.toLowerCase() === (m.short ?? m.name?.split(' ')[0] ?? '').toLowerCase())?.id;
    const shown = (found ?? m.id) as MemberId;
    toSlug.set(m.id, shown); toId.set(shown, m.id);
  }
}

/** The workspace's members, learning their slugs on the way. */
export async function loadMembers(): Promise<Schemas['Member'][]> {
  const list = await must(api.GET('/members'));
  learnMembers(list);
  return list;
}

/** API member id -> what the screens call that member. */
export const slug = (id: string) => toSlug.get(id) ?? (id as MemberId);
/** What the screens call a member -> their API id. */
export const memberId = (shown: string) => toId.get(shown) ?? shown;
/** Whether a member the screens show (by slug) is a member on the API. */
export const isApiMember = (shown: string) => toId.has(shown);
