import { useState } from 'react';
import { useStore } from '../store';
import { Modal, Field } from './ui';
import { done } from '../hooks';
import { budgetCategories, functions, inr } from '@mock';

const titles = { task: 'New task', expense: 'New expense', guest: 'New guest', note: 'New note', memory: 'New memory' } as const;

export function QuickAdd() {
  const kind = useStore(s => s.quick); const setUI = useStore(s => s.setUI);
  return <Modal open={!!kind} onClose={() => setUI({ quick: null })} title={kind ? titles[kind] : ''}>{kind && <Form key={kind} kind={kind} close={() => setUI({ quick: null })} />}</Modal>;
}

function Form({ kind, close }: { kind: NonNullable<ReturnType<typeof useStore.getState>['quick']>; close: () => void }) {
  const st = useStore();
  const [text, setText] = useState(''); const [amount, setAmount] = useState(''); const [cat, setCat] = useState(st.budget.categories[0]?.id ?? '');
  const [fn, setFn] = useState('sangeet'); const [due, setDue] = useState('2026-12-20'); const [side, setSide] = useState<'bride' | 'groom' | 'friends'>('bride');
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (!text.trim() && kind !== 'expense') return;
    if (kind === 'task') { const t = st.addTask({ title: text.trim(), functionId: fn, due }); done('Task added · Our space', () => st.setTasks(x => x.filter(y => y.id !== t.id))); }
    if (kind === 'expense') {
      const n = Number(amount.replace(/,/g, '')) || 0; const c = st.budget.categories.find(x => x.id === cat);
      st.setBudget(b => ({ ...b, categories: b.categories.map(x => x.id !== cat ? x : { ...x, items: [...x.items, { id: 'i' + Math.random().toString(36).slice(2, 7), name: text.trim() || 'New expense', amount: n, payments: [{ id: 'p' + Math.random().toString(36).slice(2, 7), spent: n, note: '', source: 'Couple', custom: {} }] }] }) }));
      done(`Expense added · ${inr(n)} in ${c?.name}`);
    }
    if (kind === 'guest') { const id = 'q' + Math.random().toString(36).slice(2, 6); st.setGuests(g => [{ id, name: text.trim(), household: text.trim().split(' ').pop() ?? '', headcount: 1, side, relation: 'Added', city: '', tags: [], diet: 'Veg', outOfTown: false, phone: '', rsvp: { haldi: 'pending', mehendi: 'pending', sangeet: 'pending', wedding: 'pending', reception: 'pending' } }, ...g]); done('Guest added · Our space', () => st.setGuests(g => g.filter(x => x.id !== id))); }
    if (kind === 'note') { st.addNote(text.trim()); done('Note saved · Our space'); }
    if (kind === 'memory') { st.addMemory({ date: 'Dec 2026', place: 'Jaipur', title: text.trim(), story: 'Added just now.', tint: '#F3E7CC', hasPhoto: false }); done('Memory added to Our Journey'); }
    close();
  };
  return (
    <form className="flex col g12" onSubmit={submit}>
      <Field label={kind === 'expense' ? 'What for' : kind === 'guest' ? 'Guest name' : kind === 'memory' ? 'Memory title' : kind === 'note' ? 'Note' : 'Title'}>
        {kind === 'note' ? <textarea className="textarea" autoFocus rows={3} value={text} onChange={e => setText(e.target.value)} aria-label="Note" /> : <input className="input" autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Title" />}
      </Field>
      {kind === 'expense' && <div className="grid g2"><Field label="Amount (₹)"><input className="input" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount" /></Field><Field label="Category"><select className="select" value={cat} onChange={e => setCat(e.target.value)}>{st.budget.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>}
      {kind === 'task' && <div className="grid g2"><Field label="Event"><select className="select" value={fn} onChange={e => setFn(e.target.value)}>{functions.filter(f => f.status === 'upcoming').map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field><Field label="Due"><input className="input" type="date" value={due} onChange={e => setDue(e.target.value)} /></Field></div>}
      {kind === 'guest' && <Field label="Side"><select className="select" value={side} onChange={e => setSide(e.target.value as typeof side)}><option value="bride">Bride's side</option><option value="groom">Groom's side</option><option value="friends">Friends</option></select></Field>}
      <div className="flex jc-e g8"><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn primary">Add</button></div>
    </form>
  );
}
void budgetCategories;
