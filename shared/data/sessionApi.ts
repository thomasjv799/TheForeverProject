/**
 * Who is signed in (#30): the start-up check, Google sign-in, sign-out, and
 * a signal when the API stops recognising the session (expired, or ended on
 * another device). A 401 is the only answer that means "signed out"; a 403
 * `/problems/invite-only` means signed in but in no workspace (#31); any
 * other failure is a problem reaching the API, not a sign-in question.
 */
import { must, ApiProblem, type Schemas } from '@api/client';
import { api } from './apiBase';

export type Me = Schemas['Me'];

/** What start-up found: a member, nobody, or someone signed in whom the API gave no workspace (invite-only, #31). */
export type Session = { kind: 'signedIn'; me: Me } | { kind: 'signedOut' } | { kind: 'inviteOnly' };

export const INVITE_ONLY = '/problems/invite-only';

/** The caller from `/me`, signed out on a 401, or invite-only. Other failures throw. */
export async function currentSession(): Promise<Session> {
  try {
    return { kind: 'signedIn', me: await must(api.GET('/me')) };
  } catch (e) {
    if (e instanceof ApiProblem && e.status === 401) return { kind: 'signedOut' };
    if (e instanceof ApiProblem && e.status === 403 && e.problem?.type === INVITE_ONLY) return { kind: 'inviteOnly' };
    throw e;
  }
}

/** Where "Continue with Google" goes: the API's start route, returning to `returnTo` (an app path). */
export function signInHref(returnTo: string): string {
  return `/api/v1/auth/google/start?${new URLSearchParams({ returnTo })}`;
}

/** Ends this device's session. Already signed out (401) counts as done. */
export async function signOut(): Promise<void> {
  const { response } = await api.POST('/auth/signout');
  if (!response.ok && response.status !== 401) throw new ApiProblem(response.status, undefined);
}

const listeners = new Set<() => void>();
api.use({
  onResponse({ response }) {
    if (response.status === 401) listeners.forEach(f => f());
  },
});

/** Calls `f` whenever any API call answers 401; returns the unsubscribe. */
export function onSignedOut(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
