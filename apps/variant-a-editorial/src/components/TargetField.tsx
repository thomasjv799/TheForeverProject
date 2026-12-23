import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { inr } from '@mock';
import { useStore } from '../store';
import { rupees, NOT_RUPEES } from '../lib';

/** A Target shown as a figure; click to type a new one. Empty clears it. */
export function TargetField({ label, value, onSave }: { label: string; value: number | null; onSave: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const say = useStore(s => s.say);
  const button = useRef<HTMLButtonElement>(null), back = useRef(false);
  // Back to the figure after Enter or Escape; clicking elsewhere keeps its own focus.
  useEffect(() => { if (draft === null && back.current) { back.current = false; button.current?.focus(); } }, [draft]);
  const save = () => {
    if (draft === null) return;
    const v = rupees(draft); setDraft(null);
    if (Number.isNaN(v)) say(NOT_RUPEES); else if (v !== value) onSave(v);
  };
  if (draft !== null) return (
    <input className="input" style={{ width: 150 }} autoFocus inputMode="numeric" aria-label={label} value={draft} onChange={e => setDraft(e.target.value)}
      onFocus={e => e.target.select()} onBlur={save}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); back.current = true; save(); } else if (e.key === 'Escape') { e.preventDefault(); back.current = true; setDraft(null); } }} />
  );
  return <button ref={button} type="button" className="btn sm" aria-label={`${label}: ${value === null ? 'not set' : inr(value)}. Change`} onClick={() => setDraft(value === null ? '' : String(value))}>{value === null ? 'Set target' : inr(value)} <Pencil size={13} /></button>;
}
