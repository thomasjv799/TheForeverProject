import type { BudgetCategory, Task } from '@mock';
import { daysUntil } from './data/source';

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

/** Downscale an image file to at most `max` px on the long side and return a data URL (keeps stored state small). */
export function readImage(file: File, max = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('read failed'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('not an image'));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const x = c.getContext('2d'); if (!x) return resolve(String(fr.result));
        x.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}
/** Read a small attachment (receipt, document) as a data URL; larger files keep only their name. */
export function readAttachment(file: File): Promise<{ name: string; url?: string }> {
  if (file.type.startsWith('image/')) return readImage(file, 1000).then(url => ({ name: file.name, url }));
  if (file.size > 400_000) return Promise.resolve({ name: file.name });
  return new Promise(res => { const fr = new FileReader(); fr.onload = () => res({ name: file.name, url: String(fr.result) }); fr.onerror = () => res({ name: file.name }); fr.readAsDataURL(file); });
}
export const addDaysISO = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const bgImg = (url?: string) => (url ? { backgroundImage: `url(${url})` } : undefined);
