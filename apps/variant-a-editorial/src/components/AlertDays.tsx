import { useState, type MouseEvent } from 'react';
import { Plus } from 'lucide-react';

const COMMON = [0, 1, 3, 7, 14, 30];
/** The API's limits (docs/openapi.yaml, AlertDays). */
const MOST = 5, FURTHEST = 90;
const name = (n: number) => n === 0 ? 'On the day' : n === 1 ? '1 day' : `${n} days`;

/** "14 and 7 days before, and on the day": what a list of days means, or null for none. */
export function daysText(days: number[]): string | null {
  const ahead = days.filter(n => n > 0).sort((a, b) => b - a);
  const before = ahead.length && `${ahead.length > 1 ? `${ahead.slice(0, -1).join(', ')} and ` : ''}${ahead[ahead.length - 1]} ${ahead[ahead.length - 1] === 1 ? 'day' : 'days'} before`;
  return days.includes(0) ? before ? `${before}, and on the day` : 'On the day' : before || null;
}

/** How many days before a date to be emailed: the usual choices, and any other number. Every change is
 * given at once, a typed number also when its field is left. */
export function AlertDays({ label, days, onChange }: { label: string; days: number[]; onChange: (days: number[]) => void }) {
  const [other, setOther] = useState('');
  const [error, setError] = useState('');
  const full = days.length >= MOST;
  const give = (next: number[]) => onChange([...next].sort((a, b) => b - a));
  /** The days with the number typed, if there is one; an unusable one is said, and stays to be put right. */
  const withTyped = () => {
    if (!other.trim()) return days;
    const n = Number(other);
    if (!Number.isInteger(n) || n < 0 || n > FURTHEST) { setError(`Enter a number of days from 0 to ${FURTHEST}.`); return days; }
    setOther(''); setError('');
    return days.includes(n) ? days : [...days, n];
  };
  const add = () => { const next = withTyped(); if (next !== days) give(next); };
  const toggle = (n: number) => {
    const all = withTyped();
    give(days.includes(n) ? all.filter(x => x !== n) : all.includes(n) || all.length >= MOST ? all : [...all, n]);
  };
  // Focus stays in the field when a chip is clicked, or adding what's typed would move the chip from under the pointer.
  const hold = (e: MouseEvent) => { if (other.trim()) e.preventDefault(); };
  return (
    <div className="stack s" role="group" aria-label={`Days ahead: ${label}`} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) add(); }}>
      <div className="hstack" style={{ gap: 8 }}>
        {[...new Set([...COMMON, ...days])].sort((a, b) => a - b).map(n => {
          const on = days.includes(n);
          return <button key={n} type="button" aria-pressed={on} disabled={full && !on} className={`chip btnlike ${on ? 'on' : ''}`} onMouseDown={hold} onClick={() => toggle(n)}>{name(n)}</button>;
        })}
        {/* Not a form: this sits inside others. */}
        {!full && <span className="hstack alert-other">
          <input className="input" inputMode="numeric" aria-label={`Other days ahead: ${label}`} placeholder="Other" value={other}
            onChange={e => { setOther(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <button type="button" className="icon-btn sm" aria-label={`Add other days ahead: ${label}`} disabled={!other.trim()} onClick={add}><Plus size={15} /></button>
        </span>}
      </div>
      {error && <span role="alert" className="small rose">{error}</span>}
      {full && <span className="small mute">That's the most you can choose. Take one off to pick another.</span>}
    </div>
  );
}
