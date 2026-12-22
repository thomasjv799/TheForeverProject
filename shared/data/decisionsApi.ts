/**
 * Decisions through the API (#64). A new option has only the form's own id
 * until it is saved, so choosing one is sent as its place in the list. An edit
 * sends only what changed: a link to the other Partner's private task arrives
 * as none, and must not be cleared by someone who can't see it. A change that
 * depends on what was there (the options, the choice, who decides) says which copy it
 * was made from, and the API refuses it (409) if the other Partner has since saved another.
 */
import { must, type Schemas } from '@api/client';
import type { Decision } from '@mock';
import { api, memberId, slug } from './apiBase';

const decisionFromApi = (d: Schemas['Decision']): Decision => ({ ...d, deciders: d.deciders.map(slug) });

export const loadDecisions = async () => (await must(api.GET('/decisions'))).map(decisionFromApi);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const target = (l: Decision['link']) => l && { type: l.type, id: l.id };

/** `before`: the decision as it was when the edit began; undefined for a new one. */
export async function saveDecision(d: Decision, before?: Decision): Promise<Decision> {
  const saved = new Set(before?.options.map(o => o.id));
  const body: Schemas['DecisionInput'] & { ifUpdatedAt?: string } = {};
  if (d.question !== before?.question) body.question = d.question;
  if (!same(d.options, before?.options ?? [])) body.options = d.options.map(o => saved.has(o.id) ? { id: o.id, label: o.label } : { label: o.label });
  const chose = d.chosenOptionId !== (before?.chosenOptionId ?? null);
  if (chose) {
    if (d.chosenOptionId === null || saved.has(d.chosenOptionId)) body.chosenOptionId = d.chosenOptionId;
    else body.chosenIndex = d.options.findIndex(o => o.id === d.chosenOptionId);
  }
  // With another choice the date goes too, even if unchanged: without one the server puts today's.
  if (d.chosenOptionId !== null && (chose || d.date !== before?.date)) body.date = d.date;
  if (!same(d.deciders, before?.deciders ?? [])) body.deciders = d.deciders.map(memberId);
  if (before?.updatedAt && Object.keys(body).some(k => k !== 'question')) body.ifUpdatedAt = before.updatedAt;
  if (d.reason !== (before?.reason ?? '')) body.reason = d.reason;
  if (!same(target(d.link), target(before?.link ?? null))) body.link = target(d.link);
  return decisionFromApi(before
    ? await must(api.PATCH('/decisions/{decisionId}', { params: { path: { decisionId: d.id } }, body }))
    : await must(api.POST('/decisions', { body: { ...body, question: d.question } })));
}

export const deleteDecision = (id: string) => must(api.DELETE('/decisions/{decisionId}', { params: { path: { decisionId: id } } }));
