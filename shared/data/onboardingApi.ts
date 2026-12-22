/**
 * Onboarding (#37, #39). `/me` says whether the caller is due it (`Me.onboarding`);
 * its steps save through the ordinary endpoints, and the markers at the end
 * here: the Workspace's (`finishOnboarding`) and the caller's own personal
 * steps (`finishPersonalOnboarding`). Step 5's partner Invite and the personal
 * Target step have their small reads and writes here too.
 */
import { must, ApiProblem, type Schemas } from '@api/client';
import { api } from './apiBase';

/** Which Onboarding the caller should see now; null for none. */
export type OnboardingDue = Schemas['Me']['onboarding'];

/** Ends the Workspace's Onboarding; the workspace as the API now has it. */
export async function finishOnboarding(skipped: boolean): Promise<Schemas['Workspace']> {
  return must(api.POST('/workspace/onboarding', { body: { skipped } }));
}

/** Records that the caller finished (or skipped) their personal steps (#39); `/me` as it now is. */
export async function finishPersonalOnboarding(): Promise<Schemas['Me']> {
  return must(api.POST('/me/onboarding'));
}

// ── Invites: step 5 (your partner), and anyone from Members (#49) ────────────

export type PartnerInvite = { id: string; email: string };

/** Where the other Partner is: joined already (their name), invited (the pending Invite), or neither yet. */
export type PartnerState = { kind: 'joined'; name: string } | { kind: 'invited'; invite: PartnerInvite } | { kind: 'none' };

export async function partnerState(myId: string): Promise<PartnerState> {
  const [members, invites] = await Promise.all([must(api.GET('/members')), must(api.GET('/invites'))]);
  const other = members.find(m => m.role === 'partner' && m.id !== myId);
  if (other) return { kind: 'joined', name: other.short ?? other.name ?? 'Your partner' };
  const invite = invites.find(i => i.role === 'partner');
  return invite ? { kind: 'invited', invite: { id: invite.id, email: invite.email ?? '' } } : { kind: 'none' };
}

/** Someone to invite (#49). `scope` is a Coordinator's: the API ignores a Partner's, and scopes a Helper by their tasks. */
export type InviteInput = { email: string; role: Schemas['Role']; scope?: Schemas['MemberScope'] };
export type Invite = InviteInput & { id: string };

const inviteFromApi = (i: Schemas['Invite']): Invite => ({ id: i.id, email: i.email ?? '', role: i.role ?? 'helper', scope: i.scope });

/** The Workspace's pending Invites (Partners only). */
export const loadInvites = async (): Promise<Invite[]> => (await must(api.GET('/invites'))).map(inviteFromApi);

/** Invites someone; on a refusal, throws a sentence the screen can show. */
export async function invite({ email, role, scope }: InviteInput): Promise<Invite> {
  try {
    return inviteFromApi(await must(api.POST('/invites', { body: { email, role, ...(scope && { scope }) } })));
  } catch (e) {
    const type = e instanceof ApiProblem ? e.problem?.type : undefined;
    if (type === '/problems/already-a-member') throw new Error('That email already belongs to a workspace.');
    if (type === '/problems/duplicate-invite') throw new Error('That email has been invited already.');
    if (type === '/problems/partner-limit') throw new Error('Your partner has been invited already.');
    if (e instanceof ApiProblem && e.status === 400) {
      if (e.problem?.title.includes('function')) throw new Error('One of those functions has been deleted. Reload the page and try again.');
      throw new Error('Enter a valid email address.');
    }
    throw e;
  }
}

/** Invites `email` as the other Partner. */
export async function invitePartner(email: string): Promise<PartnerInvite> {
  const made = await invite({ email, role: 'partner' });
  return { id: made.id, email: made.email || email };
}

export async function revokeInvite(id: string): Promise<void> {
  await must(api.DELETE('/invites/{inviteId}', { params: { path: { inviteId: id } } }));
}

// ── The personal Target ──────────────────────────────────────────────────────

/** The caller's own personal Target, or null when not set. */
export async function personalTarget(myId: string): Promise<number | null> {
  const budget = await must(api.GET('/budget'));
  return budget.targets.partners.find(p => p.memberId === myId)?.target ?? null;
}

/** Sets the caller's own personal Target; null clears it. */
export async function setPersonalTarget(amount: number | null): Promise<void> {
  await must(api.PATCH('/budget/targets', { body: { personal: amount } }));
}
