/**
 * My space through the API (#7, #15), in the mock's shapes: the Forever
 * Challenge, grooming, goals, habits and the journal. The /me routes are the
 * caller's own. The other partner arrives as numbers over everything
 * (partnerStatus) plus their Visible items, read-only (ADR 0006).
 */
import { must, type Schemas } from '@api/client';
import type { Appointment, ChallengeRule, DayLog, Goal, GroomingRoutine, Habit, JournalEntry, MemberId, MySpaceVisibility } from '@mock';
import { api, slug } from './apiBase';
import { isLocal, uploadFromUrl } from './filesApi';

// ── Challenge ────────────────────────────────────────────────────────────────

export type ApiChallenge = Schemas['Challenge'];

export const loadChallenge = () => must(api.GET('/me/challenge'));

export const updateChallenge = (body: Schemas['ChallengeInput']) => must(api.PATCH('/me/challenge', { body }));

export const ruleFromApi = (r: Schemas['ChallengeRule']): ChallengeRule =>
  ({ id: r.id, label: r.label ?? '', detail: r.detail ?? '', kind: r.kind ?? 'check', mandatory: r.mandatory });

export const dayFromApi = (d: Schemas['DayLog']): DayLog & { weightKg?: number } =>
  ({ date: d.date, done: d.done ?? {}, waterMl: d.waterMl ?? 0, note: d.note, status: d.status, weightKg: d.weightKg ?? undefined });

export const addRule = (label: string, detail: string) =>
  must(api.POST('/me/challenge/rules', { body: { label, kind: 'check', ...(detail ? { detail } : {}) } }));

export const updateRule = (id: string, body: { label?: string; detail?: string }) =>
  // kind has a default in the contract, so the generated type wants it; a PATCH leaves it as it is.
  must(api.PATCH('/me/challenge/rules/{ruleId}', { params: { path: { ruleId: id } }, body: body as never }));

export const deleteRule = (id: string) => must(api.DELETE('/me/challenge/rules/{ruleId}', { params: { path: { ruleId: id } } }));

export const logDay = (date: string, body: Schemas['DayLogInput']) =>
  must(api.PUT('/me/challenge/days/{date}', { params: { path: { date } }, body }));

/** A picked photo (data: or blob: URL) is uploaded first; undefined removes the week's photo. */
export async function setWeeklyPhoto(week: number, url: string | undefined): Promise<void> {
  if (!url) { await must(api.DELETE('/me/challenge/photos/{week}', { params: { path: { week } } })); return; }
  if (!isLocal(url)) return;
  const file = await uploadFromUrl(url, `week-${week}.jpg`);
  await must(api.PUT('/me/challenge/photos/{week}', { params: { path: { week } }, body: { fileId: file.id } }));
}

// ── Grooming ─────────────────────────────────────────────────────────────────

type ApiGrooming = Schemas['GroomingItem'];

const vis = (v: Schemas['MySpaceVisibility'] | undefined): MySpaceVisibility => v ?? 'visible';

/** Grooming items carry no owner on the wire: /me/grooming is the viewer's own and /partner/grooming the partner's (`owner`). */
export function groomingFromApi(items: ApiGrooming[], owner: MemberId): { routines: GroomingRoutine[]; appointments: Appointment[] } {
  return {
    routines: items.filter(x => x.kind === 'routine').map(x => ({ id: x.id, title: x.title ?? '', when: x.when ?? '', owner, done: x.done, visibility: vis(x.visibility) })),
    appointments: items.filter(x => x.kind === 'appointment').map(x => ({ id: x.id, title: x.title ?? '', date: x.date ?? '', time: x.time ?? '', place: x.place ?? '', owner, visibility: vis(x.visibility) })),
  };
}

export const loadGrooming = async (owner: MemberId) => groomingFromApi(await must(api.GET('/me/grooming')), owner);

export function groomingBody(kind: 'routines' | 'appointments', item: GroomingRoutine | Appointment): Schemas['GroomingItemInput'] {
  if (kind === 'routines') {
    const r = item as GroomingRoutine;
    return { kind: 'routine', title: r.title, when: r.when, done: !!r.done, visibility: r.visibility };
  }
  const a = item as Appointment;
  return { kind: 'appointment', title: a.title, date: a.date || null, time: a.time || null, place: a.place, visibility: a.visibility };
}

export const createGrooming = (body: Schemas['GroomingItemInput']) => must(api.POST('/me/grooming', { body: body as never }));
export const updateGrooming = (id: string, body: Schemas['GroomingItemInput']) =>
  must(api.PATCH('/me/grooming/{groomingId}', { params: { path: { groomingId: id } }, body }));
export const deleteGrooming = (id: string) => must(api.DELETE('/me/grooming/{groomingId}', { params: { path: { groomingId: id } } }));

// ── Goals ────────────────────────────────────────────────────────────────────

export const goalFromApi = (g: Schemas['Goal']): Goal => ({
  id: g.id, owner: g.shared ? 'both' : slug(g.owner ?? ''), title: g.title ?? '', current: g.current ?? 0, target: g.target ?? null, start: g.startValue ?? null,
  unit: g.unit ?? '', visibility: g.shared ? 'shared' : vis(g.visibility), startDate: g.startDate ?? '', targetDate: g.targetDate ?? '',
  period: '', milestones: (g.milestones ?? []).map(m => ({ label: m.label, date: m.date ?? '', done: m.done })),
});

export function goalBody(g: Goal): Schemas['GoalInput'] {
  const shared = g.owner === 'both' || g.visibility === 'shared';
  return {
    title: g.title, period: 'date', startDate: g.startDate || null, targetDate: g.targetDate || null, current: g.current,
    target: g.target, startValue: g.start ?? null, unit: g.unit || null, shared, ...(shared ? {} : { visibility: g.visibility === 'private' ? 'private' : 'visible' }),
    milestones: g.milestones.map(m => ({ label: m.label, done: m.done, ...(m.date ? { date: m.date } : {}) })),
  };
}

export const loadGoals = async () => (await must(api.GET('/me/goals'))).map(goalFromApi);
export const createGoal = async (g: Goal) => goalFromApi(await must(api.POST('/me/goals', { body: goalBody(g) as never })));
export const updateGoal = async (g: Goal) => goalFromApi(await must(api.PATCH('/me/goals/{goalId}', { params: { path: { goalId: g.id } }, body: goalBody(g) })));
export const deleteGoal = (id: string) => must(api.DELETE('/me/goals/{goalId}', { params: { path: { goalId: id } } }));

// ── Habits ───────────────────────────────────────────────────────────────────

export const habitFromApi = (h: Schemas['Habit']): Habit => ({
  id: h.id, owner: slug(h.owner), title: h.title ?? '', cadence: h.cadence ?? 'daily', startDate: h.startDate ?? '', visibility: vis(h.visibility),
  streak: h.streak, history: h.history,
});

const habitBody = (h: Habit): Schemas['HabitInput'] => ({ title: h.title, cadence: h.cadence, visibility: h.visibility, ...(h.startDate ? { startDate: h.startDate } : {}) });

export const loadHabits = async () => (await must(api.GET('/me/habits'))).map(habitFromApi);
export const createHabit = async (h: Habit) => habitFromApi(await must(api.POST('/me/habits', { body: habitBody(h) as never })));
export const updateHabit = async (h: Habit) => habitFromApi(await must(api.PATCH('/me/habits/{habitId}', { params: { path: { habitId: h.id } }, body: habitBody(h) })));
export const deleteHabit = (id: string) => must(api.DELETE('/me/habits/{habitId}', { params: { path: { habitId: id } } }));
export const logHabit = async (id: string, date: string, done: boolean) =>
  habitFromApi(await must(api.PUT('/me/habits/{habitId}/history/{date}', { params: { path: { habitId: id, date } }, body: { done } })));

// ── Journal ──────────────────────────────────────────────────────────────────

export const entryFromApi = (e: Schemas['JournalEntry']): JournalEntry => ({ id: e.id, owner: slug(e.owner), date: e.date ?? '', text: e.text ?? '' });

export const loadJournal = async () => (await must(api.GET('/me/journal'))).map(entryFromApi);
export const createEntry = async (text: string) => entryFromApi(await must(api.POST('/me/journal', { body: { text } })));
export const updateEntry = async (e: JournalEntry) =>
  entryFromApi(await must(api.PATCH('/me/journal/{entryId}', { params: { path: { entryId: e.id } }, body: { text: e.text, date: e.date } })));
export const deleteEntry = (id: string) => must(api.DELETE('/me/journal/{entryId}', { params: { path: { entryId: id } } }));

// ── The other partner ────────────────────────────────────────────────────────

export type PartnerStatus = Schemas['PartnerStatus'];
/** The other partner's Visible items, read-only (ADR 0006). Their Private ones only count in PartnerStatus. */
export interface PartnerItems { goals: Goal[]; habits: Habit[]; routines: GroomingRoutine[]; appointments: Appointment[] }
export interface PartnerView { status: PartnerStatus; items: PartnerItems }

/** Null with no other partner yet (the API answers 404 then; asking would log an error). */
export async function loadPartner(): Promise<PartnerView | null> {
  const partners = (await must(api.GET('/members'))).filter(m => m.role === 'partner');
  if (partners.length < 2) return null;
  const [status, goals, habits, grooming] = await Promise.all([
    must(api.GET('/partner/status')), must(api.GET('/partner/goals')), must(api.GET('/partner/habits')), must(api.GET('/partner/grooming')),
  ]);
  return { status, items: { goals: goals.map(goalFromApi), habits: habits.map(habitFromApi), ...groomingFromApi(grooming, slug(status.memberId)) } };
}
