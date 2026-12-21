/**
 * Onboarding (#37). `/me` says whether the caller is due it (`Me.onboarding`);
 * each step saves through the ordinary adapters (functions, workspace, ...),
 * and this records only that it is over, finished or skipped.
 */
import { must, type Schemas } from '@api/client';
import { api } from './apiBase';

/** Which Onboarding the caller should see now; null for none. */
export type OnboardingDue = Schemas['Me']['onboarding'];

/** Ends the Workspace's Onboarding; the workspace as the API now has it. */
export async function finishOnboarding(skipped: boolean): Promise<Schemas['Workspace']> {
  return must(api.POST('/workspace/onboarding', { body: { skipped } }));
}
