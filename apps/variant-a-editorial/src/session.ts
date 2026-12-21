/**
 * Whether anyone is signed in (#30). In API mode the app asks `/me` at
 * start-up and shows the sign-in screen on a 401, and any later 401 (an
 * expired session, or one ended on another device) does the same without
 * leaving the page, so signing in again lands back on it. Someone signed in
 * whom the API gave no workspace (#31) sees the invite-only screen. Mock mode starts
 * signed in; its sign-out and sign-in only flip this flag, for design work.
 */
import { create } from 'zustand';
import { currentSession, onSignedOut, signOut as endSession, type Me } from '@data/sessionApi';
import { finishOnboarding } from '@data/onboardingApi';
import { usesApi } from './data/source';

type Status = 'checking' | 'signedIn' | 'signedOut' | 'inviteOnly' | 'unreachable';

interface SessionState {
  status: Status;
  me: Me | null;
  /** Ask the API who is signed in (API mode); mock mode is signed in already. */
  check: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Mock mode only: "Continue with Google" without Google. */
  mockSignIn: () => void;
  /** End the Workspace's Onboarding, finished or skipped (#37); false if the API refused. */
  endOnboarding: (skipped: boolean) => Promise<boolean>;
}

export const useSession = create<SessionState>(set => ({
  status: usesApi ? 'checking' : 'signedIn',
  me: null,
  check: async () => {
    if (!usesApi) return;
    try {
      const found = await currentSession();
      set(found.kind === 'signedIn' ? { status: 'signedIn', me: found.me } : { status: found.kind, me: null });
    } catch {
      set({ status: 'unreachable' });
    }
  },
  signOut: async () => {
    if (usesApi) await endSession();
    set({ status: 'signedOut', me: null });
  },
  mockSignIn: () => set({ status: 'signedIn' }),
  endOnboarding: async skipped => {
    if (!usesApi) return true;
    try {
      const workspace = await finishOnboarding(skipped);
      set(s => ({ me: s.me && { ...s.me, workspace, onboarding: null } }));
      return true;
    } catch {
      return false;
    }
  },
}));

if (usesApi) onSignedOut(() => useSession.setState({ status: 'signedOut', me: null }));
