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
import { finishOnboarding, finishPersonalOnboarding } from '@data/onboardingApi';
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
  /** End the Onboarding the caller is due, finished or skipped: the Workspace's (#37), or the invited
   * Partner's personal steps (#39); false if the API refused. */
  endOnboarding: (skipped: boolean) => Promise<boolean>;
  /** Record that the caller finished their personal steps without ending the Workspace's Onboarding
   * (the creating Partner's step 6, #39); false if the API refused. */
  recordPersonalSteps: () => Promise<boolean>;
}

export const useSession = create<SessionState>((set, get) => ({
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
      if (get().me?.onboarding === 'personal') {
        set({ me: await finishPersonalOnboarding() });
        return true;
      }
      const workspace = await finishOnboarding(skipped);
      set(s => ({ me: s.me && { ...s.me, workspace, onboarding: null } }));
      return true;
    } catch {
      return false;
    }
  },
  recordPersonalSteps: async () => {
    if (!usesApi) return true;
    try {
      const me = await finishPersonalOnboarding();
      set(s => ({ me: s.me && { ...s.me, personalOnboardedAt: me.personalOnboardedAt } }));
      return true;
    } catch {
      return false;
    }
  },
}));

if (usesApi) onSignedOut(() => useSession.setState({ status: 'signedOut', me: null }));
