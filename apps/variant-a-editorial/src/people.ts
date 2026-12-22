/**
 * Who "me" and "the other partner" are (#27). In api mode the viewer is the signed-in Partner (from /me) and
 * the members are the API's; in mock mode, the demo's pick of the mock couple. Screens never name a Partner
 * themselves: they take both from here, so whichever Partner signs in reads the other's name.
 */
import type { Member, MemberId } from '@mock';
import { useStore } from './store';
import { useSession } from './session';
import { usesApi } from './data/source';

export interface Couple {
  viewer: MemberId;
  me: Member | undefined;
  /** The other Partner; undefined until they join. */
  partner: Member | undefined;
  /** The other Partner's short name, or "your partner" before they join (lower case: mid-sentence). */
  partnerName: string;
  /** The Partners' short names in joining order, e.g. "Thomas & Helena"; '' before anyone is known. */
  names: string;
  members: Member[];
}

export function couple(members: Member[], viewer: MemberId): Couple {
  const partners = members.filter(m => m.role === 'owner');
  const me = members.find(m => m.id === viewer);
  // Only a Partner has another Partner: a Coordinator or Helper is neither.
  const partner = me?.role === 'owner' ? partners.find(m => m.id !== viewer) : undefined;
  return {
    viewer, members, partner, me,
    partnerName: partner?.short ?? 'your partner',
    names: partners.map(m => m.short).join(' & '),
  };
}

export function useCouple(): Couple {
  const members = useStore(s => s.members);
  const viewer = useStore(s => s.viewer);
  return couple(members, viewer);
}

/** Whether the viewer is one of the couple. What only Partners may change isn't offered to anyone else (docs/access.md).
 * In api mode the role is `/me`'s, known before the members have loaded. */
export const useIsPartner = () => {
  const { me } = useCouple(), role = useSession(s => s.me?.member.role);
  return usesApi ? role === 'partner' : me?.role === 'owner';
};
/** Whether the viewer may add, edit and delete tasks: a Helper only moves theirs along, ticks subtasks and comments. */
export const useMayPlan = () => {
  const { me } = useCouple(), role = useSession(s => s.me?.member.role);
  return usesApi ? !!role && role !== 'helper' : me?.role !== 'helper';
};

/** "Helena's" for the other Partner; "Your partner's" before they join. */
export const possessive = (c: Couple) => c.partner ? `${c.partner.short}'s` : "Your partner's";
/** A sentence that starts with the partner's name: "Helena" or "Your partner". */
export const Partner = (c: Couple) => c.partner?.short ?? 'Your partner';
/** Any member's short name, from the workspace's own members (never the mock's list, #46); undefined for someone no longer in it. */
export const shortName = (id: string) => useStore.getState().members.find(m => m.id === id)?.short;
