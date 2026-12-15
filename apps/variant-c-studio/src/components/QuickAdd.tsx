import { useState } from 'react';
import { useStore, uid, TODAY, type QuickKind } from '../store';
import { Modal, Field } from './ui';
import { EntityModal, type EntityKind } from './Forms';
import { done } from '../hooks';
import { inr, type Guest } from '@mock';
import { functions, pendingRsvp, functionId } from '../data/live';
import { usesApi } from '../data/source';

const titles = { task: 'New task', expense: 'New expense', guest: 'New guest', note: 'New note' } as const;
const entity: Record<string, EntityKind> = { memory: 'memory', decision: 'decision', vendor: 'vendor', shopping: 'shopping', research: 'research' };

export function QuickAdd() {
  const kind = useStore(s => s.quick); const setUI = useStore(s => s.setUI);
  const close = () => setUI({ quick: null });
  if (kind && entity[kind]) return <EntityModal key={kind} kind={entity[kind]} onClose={close} />;
  return <Modal open={!!kind} onClose={close} title={kind ? titles[kind as keyof typeof titles] : ''}>{kind && <Form key={kind} kind={kind} close={close} />}</Modal>;
}

function Form({ kind, close }: { kind: NonNullable<QuickKind>; close: () => void }) {
  const st = useStore();
  const [text, setText] = useState(''); const [amount, setAmount] = useState(''); const [cat, setCat] = useState(st.budget.categories[0]?.id ?? '');
  const [fn, setFn] = useState(() => functionId(/wedding/i, 'wedding')); const [due, setDue] = useState(usesApi ? TODAY : '2026-12-20'); const [side, setSide] = useState<'bride' | 'groom' | 'friends'>('bride');
  // The default event is chosen before the API's functions load, so check it is still one of them.
  const event = functions.some(f => f.id === fn) ? fn : functionId(/wedding/i, functions[0]?.id ?? fn);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (!text.trim() && kind !== 'expense') return;
    if (kind === 'task') { const t = st.addTask({ title: text.trim(), functionId: event, due }); done('Task added · Our space', () => st.remove('tasks', t.id, undefined, true)); }
    if (kind === 'expense') {
      const n = Number(amount.replace(/,/g, '')) || 0; const c = st.budget.categories.find(x => x.id === cat);
      st.setBudget(b => ({ ...b, categories: b.categories.map(x => x.id !== cat ? x : { ...x, items: [...x.items, { id: uid('i'), name: text.trim() || 'New expense', amount: n, payments: [{ id: uid('p'), spent: n, note: '', source: 'Couple', custom: {} }] }] }) }));
      done(`Expense added · ${inr(n)} in ${c?.name}`);
    }
    if (kind === 'guest') { const id = uid('q'); const g: Guest = { id, name: text.trim(), household: text.trim().split(' ').pop() ?? '', headcount: 1, side, relation: 'Added', city: '', tags: [], diet: 'Non-veg', phone: '', rsvp: pendingRsvp(), accommodation: { needed: false }, pickup: { needed: false } }; st.upsert('guests', g, true); done('Guest added · Our space', () => st.remove('guests', id, undefined, true)); }
    if (kind === 'note') { st.addNote(text.trim()); done('Note saved · Our space'); }
    close();
  };
  return (
    <form className="flex col g12" onSubmit={submit}>
      <Field label={kind === 'expense' ? 'What for' : kind === 'guest' ? 'Guest name' : kind === 'note' ? 'Note' : 'Title'}>
        {kind === 'note' ? <textarea className="textarea" autoFocus rows={3} value={text} onChange={e => setText(e.target.value)} aria-label="Note" /> : <input className="input" autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Title" />}
      </Field>
      {kind === 'expense' && <div className="grid g2"><Field label="Amount (₹)"><input className="input" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount" /></Field><Field label="Category"><select className="select" value={cat} onChange={e => setCat(e.target.value)}>{st.budget.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>}
      {kind === 'task' && <div className="grid g2"><Field label="Event"><select className="select" value={event} onChange={e => setFn(e.target.value)}>{functions.filter(f => f.status === 'upcoming').map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field><Field label="Due"><input className="input" type="date" value={due} onChange={e => setDue(e.target.value)} /></Field></div>}
      {kind === 'guest' && <Field label="Side"><select className="select" value={side} onChange={e => setSide(e.target.value as typeof side)}><option value="bride">Bride's side</option><option value="groom">Groom's side</option><option value="friends">Friends</option></select></Field>}
      <div className="flex jc-e g8"><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn primary">Add</button></div>
    </form>
  );
}
void TODAY;
