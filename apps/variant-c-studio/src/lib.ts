import type { BudgetCategory, Task } from '@mock';
import { daysUntil } from '@mock';

export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const itemSpent = (i: BudgetCategory['items'][number]) => sum(i.payments.map(p => p.spent));
export const catAmount = (c: BudgetCategory) => sum(c.items.map(i => i.amount));
export const catSpent = (c: BudgetCategory) => sum(c.items.map(itemSpent));
export function budgetTotals(cats: BudgetCategory[]) {
  const budget = sum(cats.map(c => c.budget)), allotted = sum(cats.map(catAmount)), spent = sum(cats.map(catSpent));
  return { budget, allotted, spent, remaining: budget - spent };
}
export const isOverdue = (t: Task) => t.status !== 'done' && daysUntil(t.due) < 0;
export const urgencyColor = (u: string) => ({ past: 'var(--rose)', now: 'var(--rose)', soon: 'var(--gold)', later: 'var(--sage)' } as Record<string, string>)[u];
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const download = (name: string, text: string, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
