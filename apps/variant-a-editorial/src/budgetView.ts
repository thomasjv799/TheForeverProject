/**
 * The figures behind the budget dashboard (#64), worked out from the sheet. Everything it shows is a sum of lines,
 * and every line is in exactly one part (its owner's, or Shared), so the parts always add up to Combined. In api
 * mode a line's figures are the server's, so Combined is the server's `totals` too.
 */
import type { BudgetCategory, Member, MemberId } from '@mock';
import type { Sheet } from '@data/budgetApi';
import { catTotals } from './lib';

export type Part = MemberId | 'shared';
/** Payments with no Source are kept under this, so what the Sources paid adds up to what was paid. */
export const NO_SOURCE = '';

export interface Figures { planned: number; committed: number; paid: number; /** Planned less paid, as the server has it: negative when overspent. */ left: number }
export interface Line extends Figures {
  id: string; name: string; part: Part;
  /** How far what's committed or paid, whichever is more, is past what's planned; 0 when it isn't. */
  over: number;
  /** Paid by each Source, by its id. */
  bySource: Record<string, number>;
}

export function linesOf(categories: BudgetCategory[], partners: Member[], totals?: Sheet['totals']['lines']): Line[] {
  return categories.map(c => {
    const own = catTotals(c), server = totals?.[c.id];
    const f = server ? { planned: server.budget, committed: server.committed, paid: server.spent, left: server.left }
      : { planned: c.budget, committed: own.allotted, paid: own.spent, left: own.left };
    const bySource: Record<string, number> = {};
    for (const p of c.items.flatMap(i => i.payments)) if (p.spent) bySource[p.sourceId ?? NO_SOURCE] = (bySource[p.sourceId ?? NO_SOURCE] ?? 0) + p.spent;
    return {
      ...f, id: c.id, name: c.name, bySource, over: Math.max(0, Math.max(f.committed, f.paid) - f.planned),
      part: partners.some(p => p.id === c.ownerId) ? c.ownerId! : 'shared',
    };
  });
}

export const sum = (lines: Line[]): Figures => lines.reduce(
  (a, l) => ({ planned: a.planned + l.planned, committed: a.committed + l.committed, paid: a.paid + l.paid, left: a.left + l.left }),
  { planned: 0, committed: 0, paid: 0, left: 0 });

export const paidBy = (lines: Line[], sourceId: string) => lines.reduce((a, l) => a + (l.bySource[sourceId] ?? 0), 0);

/** "Groom's" or "Bride's"; the Partner's name while their side isn't said, or when both have the same one. */
export function whose(p: Member, partners: Member[]): string {
  const named = p.weddingSide && !partners.some(o => o.id !== p.id && o.weddingSide === p.weddingSide);
  return named ? (p.weddingSide === 'groom' ? "Groom's" : "Bride's") : `${p.short}'s`;
}

/** Round amounts for an axis from 0 to past `max`: at most four steps of 1, 2, 2.5 or 5 times a power of ten. */
export function ticks(max: number): number[] {
  if (max <= 0) return [0];
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => Math.ceil(max / s) <= 4)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
